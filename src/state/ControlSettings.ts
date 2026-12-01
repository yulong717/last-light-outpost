/**
 * 操作設定（存在 localStorage，跟存檔分開）。
 * - autoAim：手機自動瞄準。開著時，點畫面開火會鎖定面向那一側最近／最危險的霧屍，
 *   近戰鍵會轉向攻擊範圍內正在出手的霧屍；手指按住拖曳就改成手動往那個方向打。
 *   只影響觸控，電腦版一律照滑鼠方向。
 */
export interface ControlPrefs {
  autoAim: boolean;
}

const KEY = 'llo.controls';
const DEFAULTS: ControlPrefs = { autoAim: false };

function load(): ControlPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<ControlPrefs>) };
  } catch {
    // 讀不到就用預設值
  }
  return { ...DEFAULTS };
}

export const ControlSettings = {
  prefs: load(),
  set(patch: Partial<ControlPrefs>): void {
    this.prefs = { ...this.prefs, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      // 隱私模式寫不進去，忽略
    }
  },
  toggleAutoAim(): void {
    this.set({ autoAim: !this.prefs.autoAim });
  },
};
