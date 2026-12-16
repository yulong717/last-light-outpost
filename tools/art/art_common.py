#!/usr/bin/env python3
"""美術統一共用邏輯：素材分類、調色盤載入、Lab 距離、霧屍換色分區。

unify_art.py（後處理）與 check_palette.py（驗收）共用，避免兩邊分類不一致。
分類規則依 docs/ART_MASTER.md §3 的檔案位置；遮罩（*_regions）是資料不是美術，
_check_x4 是檢查圖未被遊戲載入，兩者都排除在對色之外。
"""
from __future__ import annotations

import colorsys
import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SPRITES = ROOT / "public" / "assets" / "sprites"
PALETTE_JSON = Path(__file__).with_name("palette.json")


def group_of(rel: str) -> str:
    """相對 sprites/ 的路徑 -> 類別。exclude = 不對色（遮罩／檢查圖）。"""
    name = Path(rel).name
    if "_regions" in name or "_check_x4" in name:
        return "exclude"
    if (
        name.startswith(("illus_", "evart_", "comic_", "cine_", "qte_", "stage_", "stagebn_"))
        or rel.startswith(("illus/", "stage/"))
        or "_disp" in name
        or "_big" in name
    ):
        return "illus"
    if name.startswith("zombie_"):
        return "zombie"
    if name.startswith("animal_"):
        return "animal"
    if name.startswith(("akai", "lucky", "crew_bases", "player")) or rel.startswith("grip/"):
        return "character"
    if name.startswith(("wpn_", "gun_")) or rel.startswith("weapons/"):
        return "weapon"
    if name.startswith(("scenery_", "sign_", "vsign_", "awning_")) or rel.startswith("scenery/"):
        return "scenery"
    if name.startswith(("prop_", "barricade", "bld_")) or rel.startswith("props/"):
        return "prop"
    return "other"


def is_sign(rel: str) -> bool:
    name = Path(rel).name
    return name.startswith(("sign_", "vsign_", "awning_")) or "/signs/" in rel


# 每格／每張色數上限（docs/ART_STYLE_SPEC.md §2.2 分級；場景與插圖見註解）
def color_limit(rel: str, group: str) -> int:
    name = Path(rel).name
    hires = rel.startswith("hires/")
    if group == "illus":
        return 32  # 插圖保留明暗 24–40 色，取 32
    if group == "scenery":
        # §2.2「物件／場景／UI 16（目標）」場景未量測、之後再訂；滿版立面／室內／
        # 天空壓到 16 會把漸層與暖光壓平，實測後訂 24，招牌／雨遮維持 16。
        if name == "sign_icons.png":
            return 24  # 一張表含多個招牌圖示，顏色自然多於單一招牌
        return 16 if is_sign(rel) else 24
    if group == "character":
        if name.startswith("crew_bases"):
            return 24 if hires else 16
        if name.startswith("lucky"):
            return 48
        return 32  # 阿凱與其他主角影格
    return 16  # zombie / animal / prop / weapon


# 前景素材才做 selout 描邊；遠景／天空／地面／滿版場景／插圖不描邊
SELOUT_GROUPS = {"character", "zombie", "animal", "prop", "weapon"}


def load_palette() -> dict:
    return json.loads(PALETTE_JSON.read_text(encoding="utf-8"))


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def palette_arrays(pal: dict, include_reserved: bool) -> tuple[np.ndarray, list[str]]:
    """回傳 (N,3) RGB 陣列與對應名稱；include_reserved 時主色票＋保留色。"""
    entries = list(pal["main"]) + (list(pal["reserved"]) if include_reserved else [])
    rgb = np.array([hex_to_rgb(e["hex"]) for e in entries], dtype=np.uint8)
    return rgb, [e["name"] for e in entries]


def rgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """(N,3) 0–255 RGB -> CIE L*a*b*（D65）。"""
    x = rgb.astype(float) / 255.0
    x = np.where(x > 0.04045, ((x + 0.055) / 1.055) ** 2.4, x / 12.92)
    xyz = x @ np.array(
        [[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]
    )
    xyz = xyz / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[:, 1] - 16, 500 * (f[:, 0] - f[:, 1]), 200 * (f[:, 1] - f[:, 2])], axis=1)


def zombie_region(r: int, g: int, b: int) -> str:
    """和 src/art/ZombieComposer.ts classify() 完全相同的換色分區規則。"""
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    hd = h * 360
    if v < 0.11:
        return "outline"
    if s < 0.07 and v > 0.58:
        return "shirt"
    if 165 <= hd <= 230 and s > 0.15:
        return "pants"
    if 70 <= hd <= 165 and s >= 0.07:
        return "skin"
    return "other"


def unique_colors(px: np.ndarray):
    """px (N,3) uint8 -> (uniq (M,3) uint8, counts, inverse)。打包 int32 比 axis=0 快很多。"""
    packed = (px[:, 0].astype(np.int32) << 16) | (px[:, 1].astype(np.int32) << 8) | px[:, 2].astype(np.int32)
    uniq_p, inv, cnt = np.unique(packed, return_inverse=True, return_counts=True)
    uniq = np.stack([(uniq_p >> 16) & 255, (uniq_p >> 8) & 255, uniq_p & 255], axis=1).astype(np.uint8)
    return uniq, cnt, inv
