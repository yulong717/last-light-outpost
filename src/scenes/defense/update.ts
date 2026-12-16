// 防守每格更新、霧屍情境、撿廢料、HUD 資料與結算。
import Phaser from 'phaser';
import { LANE_TOP, WORLD_WIDTH, floorOf } from '../../config';
import { splitUiObjects } from '../../render/RenderScale';
import { ECONOMY, SLOW_FLOOR, killScrapMul, nightBonusFor } from '../../data/buildings';
import { scrapFor } from '../../systems/ZombieFactory';
import { Zombie, type ZombieContext } from '../../entities/Zombie';
import { GameEvents } from '../../systems/GameEvents';
import { GameState, carriedGuns } from '../../state/GameState';
import type { GameOverData } from '../GameOverScene';
import type { DefenseScene, HudData } from '../DefenseScene';
import {
  floorBarricade,
  retreat,
  tryThrowJunk,
  updateRetreat,
  updateSideTags,
  updateStairs,
  weakestBarricade,
} from './field';
import { BASE_X, type Front } from './shared';
import { playShotFeedback, updateRig } from './view';

/**
 * 霧屍要攻擊的擋路線：路障還在就是路障，否則是據點外牆；前面有沙包牆時先拆沙包。
 * 雙面據點每一側各有一份，霧屍用自己那一側的（z.side）。
 * 多樓層據點每層一份：只看得到、打得到同一層的人（allFloors：烏鴉會飛，哪一層都追）。
 */
export function zombieContext(self: DefenseScene, front: Front = self.fronts[0], allFloors = false): ZombieContext {
  const bar = front.barricade;
  const fl = allFloors ? undefined : front.floor;
  const same = (y: number) => fl === undefined || floorOf(y) === fl;
  const lv = self.floors && front.floor !== undefined ? self.floors.levels[front.floor] : undefined;
  // 透天厝：鐵門倒了，霧屍不敲牆，往樓梯擠（走到樓梯就爬上二樓，見 updateRetreat）
  if (!bar?.alive && lv?.retreatTo !== undefined) {
    const stair = self.floors!.stairs[0];
    return {
      blockX: stair.x0,
      hitBlock: () => false,
      blockerFor: (x, y) => self.outpost.blockerFor(x, y, stair.x0, front.side),
      speedMul: (x, y) => Math.max(SLOW_FLOOR, self.outpost.speedMul(x, y) * self.terrain.speedMul(x, y)),
      player: { x: self.player.footX, y: self.player.footY, alive: self.player.alive && same(self.player.footY), body: self.player },
      hitPlayer: (d, fromX, fromY, src) => (self.heroSys ? self.heroSys.hitPlayer(d, fromX, fromY, src) : self.player.takeDamage(d, fromX, fromY)),
      others: [...self.companions.targets(), ...self.props.lureTargets(), ...(self.rescue?.targets() ?? [])].filter((t) => same(t.y)),
      zombies: self.zombies,
    };
  }
  const blocker = bar?.alive
    ? {
        blockX: bar.frontX,
        blockBody: bar,
        hitBlock: (d: number, y: number) => {
          bar.takeDamage(d, y);
          const bx = bar.frontX;
          GameEvents.of(self).emit('barricade:hit', { damage: d, y, hp: bar.hp, maxHp: bar.maxHp, x: bx });
          if (!bar.alive) {
            GameEvents.of(self).emit('barricade:break', { x: bx });
            if (self.dual) self.fx.popText(bx, LANE_TOP - 30, front.side < 0 ? '左側路障倒了！' : '右側路障倒了！', '#ff8a80');
            if (lv?.retreatTo !== undefined) retreat(self, lv.retreatTo);
            else if (lv) self.fx.popText(bx, lv.y - 70, `${lv.name} 路障倒了！`, '#ff8a80');
          }
          return true;
        },
      }
    : GameState.data.baseHp <= 0
      ? // 據點外牆破了：不再有擋路線，霧屍湧進來全場追人（失敗只看主角倒不倒下）
        { blockX: front.baseX - front.side * WORLD_WIDTH * 2, hitBlock: () => false, aggroRange: WORLD_WIDTH * 2 }
      : {
          blockX: front.baseX,
          hitBlock: (d: number) => {
            const st = GameState.data;
            const was = st.baseHp;
            st.baseHp = Math.max(0, st.baseHp - d);
            GameEvents.of(self).emit('base:hit', { damage: d, hp: st.baseHp, maxHp: st.baseMaxHp, x: front.baseX });
            if (was > 0 && st.baseHp <= 0) {
              self.fx.popText(front.baseX + front.side * 40, LANE_TOP - 30, '據點破了！霧屍湧進來了', '#ff6b6b');
              self.cameras.main.shake(220, 0.008);
            }
            return true;
          },
        };
  const minFront = blocker.blockX;
  return {
    ...blocker,
    blockerFor: (x, y) => self.outpost.blockerFor(x, y, minFront, front.side),
    speedMul: (x, y) => Math.max(SLOW_FLOOR, self.outpost.speedMul(x, y) * self.terrain.speedMul(x, y)),
    player: { x: self.player.footX, y: self.player.footY, alive: self.player.alive && same(self.player.footY) },
    // 受擊回饋（震動、紅邊、卡肉）在 wireFeedback() 裡訂閱 player:hurt
    hitPlayer: (d, fromX, fromY, src) => (self.heroSys ? self.heroSys.hitPlayer(d, fromX, fromY, src) : self.player.takeDamage(d, fromX, fromY)),
    others: [...self.companions.targets(), ...self.props.lureTargets(), ...(self.rescue?.targets() ?? [])].filter((t) => same(t.y)),
    zombies: self.zombies,
  };
}

export function update(self: DefenseScene, _time: number, deltaMs: number): void {
  if (self.uiCam) splitUiObjects(self, self.uiCam);
  if (self.ended) {
    self.crosshair?.release();
    return;
  }
  // 頓幀只凍攻擊者與受擊者（Player／Zombie.setHitstop），場景 dt 照真實時間，背景／UI／特效不停
  const dt = Math.min(deltaMs / 1000, 0.05);
  if (self.phase === 'day') {
    // 白天要點槽位：一般游標（建造模式自己會換成手指）
    self.crosshair?.release();
    self.build.update(dt);
    updateSideTags(self);
    self.companions.idle();
    // 白天：槍口朝前稍微放低；在軍械庫換了配置，手上的槍跟著換
    self.rig.setWeapon(carriedGuns(GameState.data.armory)[0] ?? 'm1911');
    updateRig(self, dt, self.player.footX + 100, self.player.footY - 20);
    return;
  }
  const inp = self.input2.update();
  // 觸控：移動和面向分開（攻擊中鎖住面向，可以倒退打）；自動瞄準開著時改寫瞄準點
  const aimRes = self.touchAim.update(Math.min(deltaMs / 1000, 0.05), inp, self.player, self.zombies, {
    stance: self.melee.stance,
    meleeBusy: self.melee.busy,
    meleeReach: self.melee.def.reach,
    gunRange: self.weapons.active.def.range,
  });

  // 近戰模式切換（4／X／觸控「持刀」）先處理：近戰模式中按換槍是回到槍
  const melee = self.melee.handleInput(inp);
  // 武器
  if (inp.selectWeapon >= 0) self.weapons.select(inp.selectWeapon);
  if (inp.nextWeapon) self.weapons.next();
  // 揮擊中按換彈不吃鍵：收招後自動開始換
  const frameDt = Math.min(deltaMs / 1000, 0.05);
  if (self.melee.reloadNow(inp.reloadPressed, frameDt)) self.weapons.reload();
  // 槍的冷卻、換彈用真實時間：卡肉不會拖慢射速
  self.weapons.update(frameDt);
  // 近戰方向：滑鼠照游標；觸控看 TouchAim（面向／自動鎖定），不是按鈕的位置
  const meleeAim = aimRes.meleeX;
  // 近戰：拿槍時隨時快揮一下，近戰模式下攻擊鍵就是揮；會打斷換彈
  self.junkCd = Math.max(0, self.junkCd - frameDt);
  if (melee.swing && self.player.alive && tryThrowJunk(self, inp.aimX, inp.aimY, melee.pressed)) {
    // 陽台上瞄準樓下：近戰鍵變成往下丟雜物
  } else if (melee.swing && self.player.alive) {
    self.weapons.cancelReload();
    self.melee.trySwing(self.player, meleeAim, melee.pressed);
  }
  const meleeRes = self.melee.update(dt, self.player, self.zombies);
  self.kills += meleeRes.kills;
  // 負重：拿機槍走得慢、近戰模式輕快、揮鈍器時站定；衝刺變快、被抓住變超慢
  const heroMul = self.heroSys ? self.heroSys.update(dt, inp.moveX !== 0 || inp.moveY !== 0) : 1;
  self.player.speedMul = self.melee.moveMul(self.weapons.active.def.moveMul) * heroMul * self.terrain.playerMul(self.player.footX, self.player.footY);

  // 主角移動：據點外牆內側到戰場右緣（揮擊中不轉身）
  // 多樓層據點：上下鍵留給樓梯；頂樓只蓋到一半，走不出去
  const lvNow = self.floors?.levels[floorOf(self.player.footY)];
  const maxX = lvNow?.x1 !== undefined ? lvNow.x1 - 6 : WORLD_WIDTH - 16;
  self.player.update(dt, self.climb ? 0 : inp.moveX, self.floors && !lvNow?.band ? 0 : inp.moveY, self.melee.aimX(self.player, aimRes.faceX), { minX: self.dual ? 16 : BASE_X + 14, maxX });
  if (self.floors) updateStairs(self, dt, inp.moveY);

  const p = self.player;
  // 手上的武器先擺好姿勢，子彈從真正的槍口射出
  self.rig.setWeapon(self.weapons.active.def.id);
  const mp = self.melee.pose;
  self.rig.setMelee(mp ? { id: self.melee.def.id, ...mp } : null);
  self.rig.bodyDrawsArms = self.player.setMeleePose(mp ?? null);
  self.rig.grip = self.player.grip;
  updateRig(self, dt, inp.aimX, inp.aimY);
  const muzzleX = self.rig.muzzle.x;
  const muzzleY = self.rig.muzzle.y;
  // 狙擊鏡：開鏡時鏡頭跟著準星平移到整張地圖（爬樓梯中不能開鏡）
  self.scope?.update(Math.min(deltaMs / 1000, 0.05), inp.scopeToggle, p.alive && melee.gunAllowed && !self.climb && !self.weapons.unarmed, p.footX, inp.aimX, inp.aimY);
  self.bolts?.update(p.footX, p.footY);
  const shot = p.alive && melee.gunAllowed && !self.climb
    ? self.weapons.tryFire(muzzleX, muzzleY, inp.aimX, inp.aimY, inp.fireHeld, inp.firePressed, self.zombies, p.moveFactor, p)
    : null;
  if (shot) {
    self.rig.fire();
    if (shot.hitstopMs > 0) self.rig.holdFlash(shot.hitstopMs);
    playShotFeedback(self, muzzleX, muzzleY, shot.angle);
    self.kills += shot.kills;
    self.headshots += shot.headshots;
  }
  // 準星與畫面回饋用真實時間，卡肉時照樣更新
  const realDt = Math.min(deltaMs / 1000, 0.05);
  const aimDist = Phaser.Math.Distance.Between(muzzleX, muzzleY, inp.aimX, inp.aimY);
  // 槍口上揚：準星跟著往上飄，鬆開扳機才慢慢回來
  const climbY = Math.tan(Phaser.Math.DegToRad(self.weapons.climbDeg)) * Math.abs(inp.aimX - muzzleX);
  self.crosshair.update(realDt, inp.aimX, inp.aimY - climbY, self.weapons.spreadNow(p.moveFactor), aimDist, p.alive && !self.melee.stance);
  self.screenFx.update(realDt, p.hp, p.maxHp);
  // 狀態畫在主角身上：生命＝腳下的光、體力＝藍弧、彈藥跟著準星（src/ui/）
  self.heroStatus?.update(realDt, { footX: p.footX, footY: p.footY, hp: p.hp, maxHp: p.maxHp, alive: p.alive, stamina: self.melee.staminaRatio });
  const wa = self.weapons.active;
  self.aimReadout?.update(realDt, {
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

  // NPC 夥伴
  const ally = self.companions.update(
    dt,
    {
      footX: p.footX,
      footY: p.footY,
      facing: p.facing,
      alive: p.alive,
      hp: p.hp,
      maxHp: p.maxHp,
      heal: (a) => p.heal(a),
    },
    self.zombies,
    (side, floor) => (self.floors ? floorBarricade(self, floor) : self.outpost.barricadeOf(side)),
  );
  self.kills += ally.kills;
  self.headshots += ally.headshots;

  // 敵人
  const ctxs = self.fronts.map((f) => zombieContext(self, f));
  const ctxL = ctxs[1] ?? ctxs[0];
  if (self.floors) {
    // 多樓層：每隻用自己那層的；烏鴉會飛，哪層都追
    const air = zombieContext(self, self.fronts[0], true);
    for (const z of self.zombies) z.update(dt, z.spec.body === 'crow' ? air : ctxs[floorOf(z.footY)] ?? ctxs[0]);
    if (self.retreated >= 0) updateRetreat(self);
  } else for (const z of self.zombies) z.update(dt, z.side < 0 ? ctxL : ctxs[0]);
  // 場景道具：油桶、火堆、汽車警報、掉落物；掩體擋路
  self.props.update(dt);
  self.props.collide(self.player);
  for (const z of self.zombies) if (!z.dead && z.spec.body !== 'crow') self.props.collide(z);
  // 地形：障礙物擋人（霧屍會繞）、油漬碰到火會燒起來
  self.terrain.collide(self.player);
  for (const z of self.zombies) if (!z.dead && z.spec.body !== 'crow') self.terrain.collide(z);
  for (const c of self.companions.companions) if (c.alive) self.terrain.collide(c);
  self.terrain.update([self.player, ...self.zombies.filter((z) => !z.dead)], self.props);
  // 陷阱與砲塔
  self.kills += self.outpost.update(dt, self.zombies);
  self.rescue?.update(dt);
  collectScrap(self);
  self.drops.update(dt, p.footX, p.footY, p.alive);
  self.zombies = self.zombies.filter((z) => z.active && !z.dead);
  for (let i = 0; i < self.zombies.length; i++) {
    for (let j = i + 1; j < self.zombies.length; j++) Zombie.separate(self.zombies[i], self.zombies[j]);
  }
  if (self.tutorial) {
    self.tutorial.update(dt);
    // 血太少就補一點，讓新手專心練操作
    if (p.hp < p.maxHp * 0.3) {
      p.heal(p.maxHp * 0.5);
      self.fx.popText(p.footX, p.footY - 56, '教學中不會倒下', '#9ad17a');
    }
    self.events.emit('hud', hud(self));
    return;
  }
  self.spawner.update(self.zombies.length);

  self.events.emit('hud', hud(self));

  // 勝負：只有主角倒下才算失敗；據點破了霧屍會湧進來，但守到天亮仍算撐過（夥伴陣亡則永久離隊）
  if (!self.player.alive) finish(self, false);
  else if (self.spawner.done && self.zombies.length === 0 && !self.rescue?.busy) finish(self, true);
}

/** 這一幀倒下的霧屍掉落廢料（不論是誰打死的），在屍體上方跳字 */
export function collectScrap(self: DefenseScene): void {
  for (const z of self.zombies) {
    if (!z.dead) continue;
    const base = scrapFor(z.spec);
    if (base <= 0) continue;
    // 同夜擊殺遞減：前 30 隻全額、31–60 隻半額、61 隻後四分之一（ECONOMY.killTiers）。
    // 小數先累積，滿 1 才跳字入帳，低價霧屍在後段不會被捨成 0。
    self.scrapKillIndex += 1;
    self.scrapCarry += base * killScrapMul(self.scrapKillIndex);
    const n = Math.floor(self.scrapCarry);
    if (n <= 0) continue;
    self.scrapCarry -= n;
    GameState.data.scrap += n;
    self.scrapEarned += n;
    self.scrapFromKills += n;
    self.fx.popText(z.footX, z.footY - 56 * (z.def.scale ?? 1), `+${n}`, '#f5d76e');
  }
  // 職業霧屍有機率掉出生前的裝備（警察掉手槍彈、士兵掉步槍彈…）
  for (const z of self.zombies) if (z.dead) self.drops.onZombieDown(z);
}

export function hud(self: DefenseScene): HudData {
  const w = self.weapons.active;
  const st = GameState.data;
  return {
    playerHp: self.player.hp,
    playerMaxHp: self.player.maxHp,
    baseHp: st.baseHp,
    baseMaxHp: st.baseMaxHp,
    // 雙面據點：顯示比較危險的那一道
    barricadeHp: weakestBarricade(self).hp,
    barricadeMaxHp: weakestBarricade(self).maxHp,
    weaponName: w.def.name,
    weaponId: w.def.id,
    weaponModel: w.def.model,
    ammo: w.ammo,
    magazine: w.def.magazine,
    reserve: self.weapons.reserve(),
    slots: self.weapons.weapons.map((g) => g.def.name),
    slot: self.weapons.current,
    meleeName: self.melee.def.name,
    meleeId: self.melee.def.id,
    meleeStance: self.melee.stance,
    unarmed: self.weapons.unarmed,
    meleeChain: self.melee.chain,
    stamina: self.melee.staminaRatio,
    meleeBusy: self.melee.busy,
    reloading: self.weapons.reloading,
    reloadProgress: self.weapons.reloadProgress,
    wave: self.tutorial ? 1 : Math.max(1, self.spawner.waveIndex + 1),
    totalWaves: self.tutorial ? 1 : self.spawner.totalWaves,
    tutorial: !!self.tutorial,
    kills: self.kills,
    companions: self.companions.hud(),
    companionOrder: self.companions.order,
    hero: self.heroSys?.hud(),
  };
}

export function finish(self: DefenseScene, survived: boolean): void {
  self.ended = true;
  self.outpost.persist();
  // 彈匣裡剩的子彈退回備彈
  self.weapons?.unloadAll();
  GameEvents.of(self).emit('game:over', { survived });
  if (survived) {
    // 天亮霧散，攻勢結束
    self.fogFront.recede();
    // 地上還沒撿的掉落物：天亮後收回據點
    self.drops.collectAll(self.player.footX, self.player.footY);
    // 十字弓的箭：天亮後把插在地上、屍體上的都撿回來
    self.bolts?.collectAll();
    // 守夜獎勵掛鉤路障完整度（所有路障平均；沒有路障的據點算全滿）
    const bars = self.fronts.map((f) => f.barricade).filter((b) => b !== undefined);
    const integrity = bars.length ? bars.reduce((a, b) => a + Math.max(0, b.hp) / b.maxHp, 0) / bars.length : 1;
    const bonus = nightBonusFor(integrity);
    GameState.data.scrap += bonus;
    self.scrapEarned += bonus;
    self.nightBonus = bonus;
    self.barricadeIntegrity = integrity;
    // 建築維護費（砲塔／照明燈）：後期出口，天亮一次扣清，不扣成負數
    const upkeep = Math.min(GameState.data.scrap, self.outpost.nightlyUpkeep());
    GameState.data.scrap -= upkeep;
    self.scrapEarned -= upkeep;
    self.upkeepPaid = upkeep;
    // 拾荒好手：多帶回一點廢料
    for (const b of self.companions.scavengeBonus()) {
      GameState.data.scrap += b.amount;
      self.scrapEarned += b.amount;
    }
    GameState.data.day += 1;
    // 新的一天直接在這裡開：探索時段補滿、換情報、負傷隊員休養，再入帳附近撿拾的廢料（結算後自動回路線圖）
    GameState.startNewDay();
    GameState.data.scrap += ECONOMY.dailySalvage;
    // 撐過了：第一場防守旗標完成、入夜前快照作廢，繼續遊戲回大地圖新的一天
    GameState.data.flags.firstNightDone = true;
    delete GameState.data.nightSnapshot;
    GameState.setResume({ scene: 'exploreMap' });
    GameState.save();
  }
  // 死亡不存檔：localStorage 留著入夜前快照那份，繼續遊戲／重打今晚都回到入夜前
  const data: GameOverData = {
    survived,
    kills: self.kills,
    headshots: self.headshots,
    scrapEarned: self.scrapEarned,
    scrapFromKills: self.scrapFromKills,
    nightBonus: survived ? self.nightBonus : 0,
    barricadeIntegrity: survived ? self.barricadeIntegrity : undefined,
    upkeep: survived ? self.upkeepPaid : 0,
    salvage: survived ? ECONOMY.dailySalvage : 0,
  };
  self.time.delayedCall(800, () => self.scene.start('GameOver', data));
}
