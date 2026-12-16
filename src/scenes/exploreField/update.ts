// 探索關卡每格更新、霧屍情境、跟隨隊員與結算。
import Phaser from 'phaser';
import { GAME_WIDTH, clampLaneY, depthForY } from '../../config';
import { AudioManager } from '../../audio/AudioManager';
import { COMPANION_ROLES } from '../../data/companions';
import { crewStats } from '../../data/crewLoadout';
import { NOISE, WALK } from '../../data/explore';
import { Zombie, type ZombieContext, type ZombieTarget } from '../../entities/Zombie';
import { GameEvents } from '../../systems/GameEvents';
import { pixelText } from '../../utils/text';
import { Announcer } from '../../ui/Announcer';
import { splitUiObjects } from '../../render/RenderScale';
import type { ExploreFieldScene, FieldResult } from '../ExploreFieldScene';
import { refreshHud, refreshInteractButton, shotFeedback, updateRig } from './hud';
import { spawnEdge, updateHints } from './setup';
import type { Follower } from './shared';
import { dormant, raiseAlarm, updateSleepers } from './stealth';
import { isHiding, nearestRoomAct, saveRoom, updateRoom } from './room';

export function update(self: ExploreFieldScene, _t: number, deltaMs: number): void {
  if (self.ended) {
    self.crosshair?.release();
    return;
  }
  // 密碼鍵盤之類的覆蓋畫面開著：整個場景停住
  if (self.paused) return;
  // 頓幀只凍攻受雙方，場景 dt 照真實時間（見 defense/update.ts）
  const dt = Math.min(deltaMs / 1000, 0.05);
  const realDt = Math.min(deltaMs / 1000, 0.05);
  self.elapsed += dt;
  const inp = self.input2.update();
  const p = self.player;
  // 躲在櫃子裡：不能動、不能打（按 F 出來）
  const hiding = isHiding(self);
  if (hiding) {
    inp.moveX = 0;
    inp.moveY = 0;
    inp.firePressed = inp.fireHeld = inp.meleePressed = inp.meleeHeld = false;
  }
  const holdOff = updateRoom(self, dt);
  // 觸控：移動和面向分開（攻擊中鎖住面向，可以倒退打）；自動瞄準開著時改寫瞄準點
  const aimRes = self.touchAim.update(realDt, inp, p, self.zombies, {
    stance: self.melee.stance,
    meleeBusy: self.melee.busy,
    meleeReach: self.melee.def.reach,
    gunRange: self.weapons.active.def.range,
  });
  // 單軸：大家都在同一條線上，瞄準高度鎖在身體的高度（手機點哪裡都打得到前方）
  if (self.single) inp.aimY = Phaser.Math.Clamp(inp.aimY, p.footY - 60, p.footY - 16);

  // 潛入中：近戰鍵先拿來暗殺
  if (!self.alerted) updateSleepers(self, dt);

  // 近戰模式切換先處理：近戰模式中按換槍是回到槍
  const melee = self.melee.handleInput(inp);
  if (inp.selectWeapon >= 0) self.weapons.select(inp.selectWeapon);
  if (inp.nextWeapon) self.weapons.next();
  // 揮擊中按換彈不吃鍵：收招後自動開始換
  if (self.melee.reloadNow(inp.reloadPressed, realDt)) self.weapons.reload();
  // 槍的冷卻、換彈用真實時間：卡肉不會拖慢射速
  self.weapons.update(realDt);
  // 近戰方向：滑鼠照游標；觸控看 TouchAim（面向／自動鎖定），不是按鈕所在的右下角
  const meleeAim = aimRes.meleeX;
  if (melee.swing && p.alive) {
    self.weapons.cancelReload();
    self.melee.trySwing(p, meleeAim, melee.pressed);
  }
  const meleeRes = self.melee.update(dt, p, self.zombies);
  self.kills += meleeRes.kills;
  // 潛行時腳步放輕；衝刺變快、被抓住變超慢
  const heroMul = self.heroSys.update(dt, inp.moveX !== 0 || inp.moveY !== 0);
  p.speedMul = (self.alerted ? self.melee.moveMul(self.weapons.active.def.moveMul) : 0.75) * heroMul;
  // 潛入中還沒被發現就蹲低走（好運姐有蹲走影格）；開槍、揮刀時站起來
  p.crouch = self.spec.mode === 'stealth' && !self.alerted && !inp.fireHeld && !self.melee.pose;
  p.update(dt, inp.moveX, inp.moveY, self.melee.aimX(p, aimRes.faceX), { minX: 20, maxX: self.worldW - 16 });

  // 手上的武器先擺好姿勢，子彈從真正的槍口射出
  self.rig.setWeapon(self.weapons.active.def.id);
  const mp = self.melee.pose;
  self.rig.setMelee(mp ? { id: self.melee.def.id, ...mp } : null);
  self.rig.bodyDrawsArms = self.player.setMeleePose(mp ?? null);
  self.rig.grip = self.player.grip;
  updateRig(self, dt, inp.aimX, inp.aimY);
  const muzzleX = self.rig.muzzle.x;
  const muzzleY = self.rig.muzzle.y;
  self.noGunCooldown = Math.max(0, self.noGunCooldown - realDt);
  if (self.spec.meleeOnly) {
    if (inp.firePressed && !self.melee.stance && self.noGunCooldown <= 0) {
      self.noGunCooldown = 1.2;
      const warn = self.sys.game.device.input.touch ? '不能開槍！按「近戰」' : '不能開槍！用近戰（E／右鍵）';
      Announcer.of(self).show([{ text: warn, size: 9, color: '#ff8a80' }], { key: 'no-gun', urgent: true, hold: 800 });
    }
  } else {
    self.scope.update(realDt, inp.scopeToggle, p.alive && melee.gunAllowed && !self.weapons.unarmed, p.footX, inp.aimX, inp.aimY);
    const def = self.weapons.active.def;
    const shot = p.alive && melee.gunAllowed
      ? self.weapons.tryFire(muzzleX, muzzleY, inp.aimX, inp.aimY, inp.fireHeld, inp.firePressed, self.zombies, p.moveFactor, p)
      : null;
    if (shot) {
      self.rig.fire();
    if (shot.hitstopMs > 0) self.rig.holdFlash(shot.hitstopMs);
      shotFeedback(self, muzzleX, muzzleY, shot.angle);
      self.kills += shot.kills;
      if (def.silent) {
        // 十字弓：不加噪音、巡邏的霧屍聽不到；只有中箭沒死的那隻會叫起來
        if (shot.hits > shot.kills) raiseAlarm(self);
      } else {
        self.exp.addNoise(NOISE.perShot);
        // 潛入中開槍：全部驚醒
        raiseAlarm(self);
      }
    }
  }
  self.bolts.update(p.footX, p.footY);
  const aimDist = Phaser.Math.Distance.Between(muzzleX, muzzleY, inp.aimX, inp.aimY);
  const climbY = Math.tan(Phaser.Math.DegToRad(self.weapons.climbDeg)) * Math.abs(inp.aimX - muzzleX);
  self.crosshair.update(realDt, inp.aimX, inp.aimY - climbY, self.weapons.spreadNow(p.moveFactor), aimDist, p.alive && !self.melee.stance);
  self.screenFx.update(realDt, p.hp, p.maxHp);
  // 狀態畫在主角身上（src/ui/）：生命＝腳下的光、體力＝藍弧、噪音＝聲波圈、彈藥跟著準星
  self.status.update(realDt, { footX: p.footX, footY: p.footY, hp: p.hp, maxHp: p.maxHp, alive: p.alive, stamina: self.melee.staminaRatio, noise: self.stage ? undefined : self.exp.noise / NOISE.max });
  const wa = self.weapons.active;
  self.aim.update(realDt, {
    aimX: inp.aimX,
    aimY: inp.aimY - climbY,
    gun: p.alive && !self.melee.stance && !self.weapons.unarmed,
    ammo: wa.ammo,
    magazine: wa.def.magazine,
    reserve: self.weapons.reserve(),
    reloading: self.weapons.reloading,
    reloadProgress: self.weapons.reloadProgress,
    weaponId: wa.def.id,
    weaponName: wa.def.name,
    meleeStance: self.melee.stance,
    meleeName: self.melee.def.name,
    chain: self.melee.chain,
    headX: p.footX,
    headY: p.footY - 62,
    grabbed: self.heroSys?.hud()?.grabbed,
  });

  updateFollowers(self, dt);
  self.props.update(dt);
  self.light?.update(dt, self.zombies);
  if (!self.single) {
    self.props.collide(p);
    for (const z of self.zombies) if (!z.dead && z.spec.body !== 'crow') self.props.collide(z);
  }
  self.roomAct = p.alive && self.room ? nearestRoomAct(self) : null;
  self.interaction = p.alive && !self.roomAct && !hiding ? self.props.nearestInteraction() : null;
  refreshInteractButton(self);

  if (self.alerted) {
    const ctx = context(self);
    for (const z of self.zombies) {
      // 沿街前進：前方遠處的霧屍先站著晃，走近了才醒
      // 主角躲起來了：霧屍停在原地東張西望，找不到就散開（room.ts 的 calmDown）
      if (holdOff || (self.spec.walk && z.footX - p.footX > WALK.wakeRange) || dormant(self, z)) z.idle(dt);
      else z.update(dt, ctx);
    }
    if (self.toSpawn > 0) {
      self.spawnTimer -= dt;
      if (self.spawnTimer <= 0) {
        self.spawnTimer = self.spawnEvery;
        self.toSpawn--;
        spawnEdge(self);
      }
    }
  }
  self.zombies = self.zombies.filter((z) => z.active && !z.dead);
  for (let i = 0; i < self.zombies.length; i++) {
    for (let j = i + 1; j < self.zombies.length; j++) Zombie.separate(self.zombies[i], self.zombies[j]);
  }
  refreshHud(self);
  updateHints(self);
  splitCameras(self);
  checkEnd(self);
}

/** 單軸模式：HUD 類物件只給不縮放的鏡頭畫，其他（世界、背景、霧）只給拉近的主鏡頭畫 */
export function splitCameras(self: ExploreFieldScene): void {
  if (self.uiCam) splitUiObjects(self, self.uiCam);
}

export function context(self: ExploreFieldScene): ZombieContext {
  const others: ZombieTarget[] = [];
  for (const f of self.followers) {
    if (f.down) continue;
    others.push({
      x: f.x,
      y: f.y,
      alive: true,
      hit: (d) => {
        hurtFollower(self, f, d);
        return true;
      },
    });
  }
  const sv = self.survivor;
  if (sv && sv.hp > 0) {
    others.push({
      x: sv.x,
      y: sv.y,
      alive: true,
      hit: (d) => {
        sv.hp = Math.max(0, sv.hp - d);
        sv.bar(sv.hp / sv.maxHp);
        sv.img.setTintFill(0xffffff);
        self.time.delayedCall(60, () => (sv.img.texture.key === 'player' ? sv.img.setTint(0xd8c090) : sv.img.clearTint()));
        return true;
      },
    });
  }
  others.push(...self.props.lureTargets());
  return {
    blockX: -100000,
    hitBlock: () => false,
    player: { x: self.player.footX, y: self.player.footY, alive: self.player.alive, body: self.player },
    hitPlayer: (d, fx, fy, src) => self.heroSys.hitPlayer(d, fx, fy, src),
    others,
    zombies: self.zombies,
    aggroRange: 4000,
    speedMul: self.light ? (x, y) => self.light!.speedMul(x, y) : undefined,
  };
}

/** 隊員跟在主角身後；戰鬥中定時開槍援護 */
export function updateFollowers(self: ExploreFieldScene, dt: number): void {
  const p = self.player;
  for (const f of self.followers) {
    if (f.down) continue;
    // 世界左緣附近隊形先壓縮（不被畫面切掉），主角往前走就自然拉開
    const tx = Math.max(32, self.squadHold && f.holdX !== undefined ? f.holdX : p.footX + f.ox * p.facing);
    const ty = clampLaneY(self.squadHold && f.holdY !== undefined ? f.holdY : p.footY + f.oy);
    f.x += (tx - f.x) * Math.min(1, dt * 3);
    f.y += (ty - f.y) * Math.min(1, dt * 3);
    const bob = Math.abs(Math.sin(self.elapsed * 8 + f.ox)) * Math.min(1, Math.abs(tx - f.x) / 10) * 1.5;
    // 單軸：邏輯 y 夾在同一條線，畫面用 oy 錯開縱深，隊員不疊在一起（P1-8）
    const vy = self.single ? f.y + f.oy * 0.55 : f.y;
    f.img.setPosition(Math.round(f.x), Math.round(vy - bob)).setDepth(depthForY(vy));
    if (!self.alerted || self.spec.meleeOnly) {
      f.img.setFlipX(p.facing < 0);
      continue;
    }
    f.cd -= dt;
    const st = crewStats(f.m);
    // 近戰型：衝上去砍附近的霧屍
    if (st.melee) {
      const ms = st.melee;
      let near: Zombie | null = null;
      let nd = 70;
      for (const z of self.zombies) {
        if (z.dead) continue;
        const d = Math.hypot(z.footX - f.x, (z.footY - f.y) * 2);
        if (d < nd) {
          nd = d;
          near = z;
        }
      }
      if (!near) continue;
      const dir = near.footX < f.x ? -1 : 1;
      f.img.setFlipX(dir < 0);
      // 往目標靠近（覆蓋跟隨位置）
      f.x += (near.footX - dir * ms.reach * 0.7 - f.x) * Math.min(1, dt * 5);
      f.y += (near.footY - f.y) * Math.min(1, dt * 4);
      if (nd <= ms.reach + 12 && f.cd <= 0) {
        f.cd = ms.windup + ms.active + ms.recovery + 0.1;
        const killed = near.takeHit({
          amount: ms.damage,
          type: ms.damageType,
          penetration: ms.penetration,
          knockback: ms.knockback,
          stagger: ms.stagger,
          headshot: false,
          dirX: dir,
          source: 'ally',
          weaponId: ms.id,
        });
        self.fx.blood(near.footX - 4 * dir, near.footY - 30, dir, near.footY, 4, 0.9);
        GameEvents.of(self).emit('ally:shoot', { role: f.m.role, x: f.x, y: f.y - 30, angle: dir > 0 ? 0 : Math.PI, weaponId: ms.id });
        if (killed) self.kills++;
        self.exp.addNoise(0.3);
      }
      continue;
    }
    const gun = st.gun;
    let target: Zombie | null = null;
    let bestD = gun.range;
    for (const z of self.zombies) {
      if (z.dead) continue;
      const d = Math.hypot(z.footX - f.x, (z.footY - f.y) * 1.4);
      if (d < bestD) {
        bestD = d;
        target = z;
      }
    }
    if (target) f.img.setFlipX(target.footX < f.x);
    if (target && f.cd <= 0) {
      f.cd = 1 / gun.fireRate + 0.3;
      const head = self.rng.chance(gun.headChance);
      const sx = f.x + (target.footX < f.x ? -12 : 12);
      const sy = f.y - 40;
      const ty2 = target.footY - (head ? 52 : 34) * (target.def.scale ?? 1);
      self.fx.bulletTracer(sx, sy, target.footX, ty2);
      self.fx.muzzleLight(sx, sy, 0.6);
      GameEvents.of(self).emit('ally:shoot', { role: f.m.role, x: sx, y: sy, angle: Math.atan2(ty2 - sy, target.footX - sx), weaponId: gun.weaponId });
      const killed = target.takeDamage(gun.damage * 1.6, gun.knockback, { headshot: head, dirX: Math.sign(target.footX - f.x) || 1 });
      if (killed) self.kills++;
      self.exp.addNoise(1);
    }
  }
}

export function hurtFollower(self: ExploreFieldScene, f: Follower, d: number): void {
  // 閃避：瘦小、身手矯健的人比較難被打中
  if (self.rng.chance(crewStats(f.m).dodge)) {
    self.fx.footDust(f.x, f.y, Math.random() < 0.5 ? -1 : 1);
    return;
  }
  const hp = Math.max(0, (self.exp.crewHp.get(f.m.id) ?? 0) - d);
  self.exp.crewHp.set(f.m.id, hp);
  f.img.setTintFill(0xffffff);
  self.time.delayedCall(60, () => (f.img.texture.key === 'player' ? f.img.setTint(COMPANION_ROLES[f.m.role].tint) : f.img.clearTint()));
  if (hp <= 0 && !f.down) {
    f.down = true;
    self.fx.popText(f.x, f.y - 60, `${f.m.name} 倒下了！`, '#ff8a80');
    self.tweens.add({ targets: f.img, angle: f.img.flipX ? 90 : -90, alpha: 0.6, duration: 300 });
    GameEvents.of(self).emit('ally:hurt', { name: f.m.name, role: f.m.role, amount: d, hp: 0, maxHp: crewStats(f.m).maxHp, x: f.x, y: f.y });
  }
}

export function checkEnd(self: ExploreFieldScene): void {
  const p = self.player;
  if (!p.alive) return finish(self, 'down');
  // 室內房間：只有走出入口（按 F）才離開
  if (self.room) return;
  const s = self.spec;
  if (self.survivor && self.survivor.hp <= 0) return finish(self, 'failed');
  if (s.goal === 'reach' && p.footX >= self.exitX - 10) return finish(self, self.alerted ? 'win' : 'clean');
  if (s.walk) return;
  // 序章一定要走到樓梯口才算過關
  if (!self.stage && self.alerted && (s.goal === 'clear' || s.goal === 'reach') && self.zombies.length === 0 && self.toSpawn === 0) {
    return finish(self, s.mode === 'stealth' ? 'win' : 'win');
  }
  if ((s.goal === 'survive' || s.goal === 'protect') && self.elapsed >= (s.seconds ?? 25)) return finish(self, 'win');
}

export function finish(self: ExploreFieldScene, result: FieldResult['result'], via?: string): void {
  if (self.ended) return;
  self.ended = true;
  if (self.room) {
    saveRoom(self);
    // 換房間：不跳大字，直接淡出
    if (result === 'door' || result === 'exit') {
      self.weapons.unloadAll();
      self.uiCam?.fadeOut(200, 0, 0, 0);
      self.cameras.main.fadeOut(200, 0, 0, 0);
      self.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        const cb = self.onDone;
        const kills = self.kills;
        self.scene.stop();
        cb({ result, kills, via });
      });
      return;
    }
  }
  self.exp.hp = Math.max(0, self.player.hp);
  self.exp.kills += self.kills;
  self.weapons.unloadAll();
  const msg = self.spec.walk && result !== 'down'
    ? `抵達${self.spec.exitLabel ?? '下一站'}`
    : self.stage && result !== 'down' && result !== 'failed'
      ? result === 'clean' && self.spec.mode === 'stealth' ? '神不知鬼不覺' : self.stage.doneText
      : { clean: '神不知鬼不覺', win: '任務完成', failed: '倖存者沒能撐住……', down: '你倒下了', door: '', exit: '' }[result];
  const ok = result === 'clean' || result === 'win';
  const t = pixelText(self, GAME_WIDTH / 2, 140, msg, 16, ok ? '#9ad17a' : '#ff6b6b').setOrigin(0.5).setScrollFactor(0).setDepth(250).setStroke('#000000', 4);
  t.setScale(0.6);
  self.tweens.add({ targets: t, scale: 1, duration: 200, ease: 'Back.easeOut' });
  AudioManager.play(ok ? 'stinger_win' : 'stinger_lose');
  // 限時目標達成時，場上的霧屍退回霧裡
  for (const z of self.zombies) self.tweens.add({ targets: z, alpha: 0, duration: 600 });
  self.time.delayedCall(1300, () => {
    self.uiCam?.fadeOut(250, 0, 0, 0);
    self.cameras.main.fadeOut(250, 0, 0, 0);
    self.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      const cb = self.onDone;
      const kills = self.kills;
      self.scene.stop();
      cb({ result, kills });
    });
  });
}
