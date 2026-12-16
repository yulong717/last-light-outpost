import { MAX_DEPLOYED, crewReady, deployedCrew, makeCrewMember, upgradeCrewMember, type CompanionRole, type CrewMember } from '../data/companions';
import { randomSeed } from '../utils/rng';
import { BACKGROUND_BY_ID, canWield } from '../data/crewBody';
import { BARRICADE_LEVELS, BUILDINGS, ECONOMY, refundFor, type BuildingKind } from '../data/buildings';
import { DAY_HOURS, ROUTE_NODES, getNode, stageOpen } from '../data/route';
import { EXPLORE_TIME, SUPPLIES, SUPPLY_PRICE, ZONES, INTEL, type IntelKind, type Loot, type SupplyId } from '../data/explore';
import { CHAPTERS, chaptersFor, startZones, type Chapter } from '../data/story';
import { getHero, type HeroId } from '../data/heroes';
import { AMMO, DUPLICATE_WEAPON_SCRAP, START_LOADOUT, gunSlot, getFirearm, getMelee, getWeapon, type AmmoType } from '../data/weapons';

/**
 * 跨場景的遊戲進度。之後白天探索、據點升級、存檔都會讀寫這裡。
 */
export interface GameStateData {
  version: number;
  day: number;
  baseHp: number;
  baseMaxHp: number;
  barricadeMaxHp: number;
  /** 軍械庫：擁有的武器、帶上場的配置、各口徑備彈 */
  armory: ArmoryData;
  scrap: number;
  /** 隊伍裡的 NPC 夥伴（陣亡會從這裡移除） */
  crew: CrewMember[];
  /** 主路障目前耐久（白天修理、夜裡被拆，跨夜保留） */
  barricadeHp: number;
  /** 雙面據點（孤島小店）左側路障的耐久；沒有就當滿血 */
  barricadeHpL?: number;
  barricadeLevel: number;
  /** 各槽位上蓋的建築（槽位定義見 src/data/buildings.ts） */
  buildings: SavedBuilding[];
  /** 已經見過的霧屍職業（第一次遇到時畫面會介紹） */
  seenZombies?: string[];
  /** 輔助用品（醫療包、開鎖工具、誘餌） */
  supplies: Record<SupplyId, number>;
  /** 今天白天還剩幾個時段可以探索 */
  dayTime: number;
  /** 今天已經去過的區域（每區一天一次） */
  exploredToday: string[];
  /** 今天的情報：哪一區發生了什麼 */
  intel?: { zone: string; kind: IntelKind };
  /** 守城據點地圖（開新遊戲時選，見 src/data/scenery.ts 的 OUTPOST_MAPS） */
  outpostMap?: string;
  /** 主線進程（見 src/data/story.ts） */
  story: StoryProgress;
  /** 選的主角（見 src/data/heroes.ts）；舊存檔沒有就當作馬克 */
  hero: HeroId;
  /** 開局教學戰鬥打完或跳過了（見 src/data/tutorial.ts） */
  tutorialDone?: boolean;
  /** 路線圖：現在在哪、今天還剩幾小時、最後經過的據點（見 src/data/route.ts）；序章之前的舊存檔沒有 */
  route?: RouteState;
  /** 每一區搜過的搜刮點 id（探索度；見 src/data/explore.ts 的 spots） */
  explored: Record<string, string[]>;
  /** 用品上限的永久加成（藥局、證物室、孤島小店倉庫） */
  supplyCap: Partial<Record<SupplyId, number>>;
  /** 已經看過開場標題卡的路線段（STAGES 的索引） */
  stagesSeen: number[];
  /** 哪一篇（主選單「繼續」顯示用；好運姐篇不走路線圖，靠 resume.building 分章） */
  campaign: CampaignId;
  /** 繼續遊戲要回到哪個流程狀態（見 ResumePoint） */
  resume: ResumePoint;
  /** 一次性教學旗標：第一次進建造、第一次守夜（不靠天數判斷，序章結束就第 2 天了） */
  flags: ProgressFlags;
  /** 入夜前快照（不含自己的 nightSnapshot）：夜晚死亡「重打今晚」還原到這裡 */
  nightSnapshot?: GameStateData;
}

export type CampaignId = 'akai' | 'lucky' | 'mark';

/**
 * 繼續遊戲的落點，只記「流程狀態」不記場景內部進度：
 * prologue = 序章重打、exploreMap = 大地圖、defenseDay = 據點白天布置、
 * interior = 好運姐篇某棟建築的入口（章節開頭重打）、assault = 馬克篇進攻的某一段開頭。
 * 探索／守夜打到一半關掉遊戲，回到最近的這種落點（守夜回到入夜前布置）。
 */
export interface ResumePoint {
  scene: 'prologue' | 'exploreMap' | 'defenseDay' | 'interior' | 'assault';
  /** interior：哪棟建築（src/data/interiors.ts 的 INTERIORS） */
  building?: string;
  /** interior：開場播好運姐篇序章劇情 */
  intro?: boolean;
  /** interior：開場播的章節標題（上一棟的 nextTitle） */
  title?: { title: string; lines: string[]; objective?: string };
  /** assault：進攻的第幾段（src/data/assault.ts 的 ASSAULT_SEGMENTS） */
  segment?: number;
}

export interface ProgressFlags {
  /** 已經進過白天布置（建造提示只在第一次顯示） */
  buildSeen: boolean;
  /** 已經撐過第一場防守（之後才用預算生成波；第一場用手調的 NIGHT_ONE） */
  firstNightDone: boolean;
  /** 第一次拿槍的瞄準／換彈提示跳過了（阿凱／好運姐兩篇共用，不重複跳） */
  gunHintSeen?: boolean;
}

/** 主選單「繼續」按鈕要顯示的存檔摘要（peekSave 回傳，不載入遊戲狀態） */
export interface SaveSummary {
  campaign: CampaignId;
  day: number;
  /** 章節標題（阿凱篇看 story.chapter，好運姐篇看 resume.building） */
  chapterTitle: string;
  resume: ResumePoint;
}

export interface RouteState {
  node: string;
  hours: number;
  /** 今天最後經過（或睡過）的據點：時間用完就只能退回這裡防守 */
  lastOutpost?: string;
}

export interface StoryProgress {
  /** 目前在第幾章（0 起算）；等於 CHAPTERS.length 代表主線完成 */
  chapter: number;
  /** 已開放的探索區域 */
  zones: string[];
  /** 劇情開場播到哪：0 = 序章還沒看，1 = 看完序章，k + 2 = 第 k 章（0 起算）的開場看過了 */
  introSeen: number;
}

function freshStory(hero: HeroId): StoryProgress {
  return { chapter: 0, zones: startZones(hero), introSeen: 0 };
}

/** 舊存檔（主線之前）：當作主線已完成，全部開放，不打斷原本的進度 */
function finishedStory(): StoryProgress {
  return {
    chapter: CHAPTERS.length + 1,
    zones: ZONES.map((z) => z.id),
    introSeen: CHAPTERS.length + 3,
  };
}

export interface ArmoryData {
  /** 擁有的武器 id（槍與近戰） */
  owned: string[];
  /** 主武器（長槍，1 鍵）；沒帶就是 null */
  primary: string | null;
  /** 副武器（手槍，2 鍵）；沒帶就是 null */
  secondary: string | null;
  /** 帶上場的近戰武器 */
  melee: string;
  /** 各口徑備彈（彈匣裡的不算） */
  ammo: Record<AmmoType, number>;
  /** 起始手槍不是無限備彈（阿凱） */
  finitePistol?: boolean;
}

/** 起始槍枝分到主／副武器槍位（同一格有兩把就留第一把） */
function slotsOf(guns: string[]): { primary: string | null; secondary: string | null } {
  const pick = (slot: 'primary' | 'secondary') => guns.find((id) => { const d = getFirearm(id); return d && gunSlot(d) === slot; }) ?? null;
  return { primary: pick('primary'), secondary: pick('secondary') };
}

/** 主角身上的槍，依 1／2 鍵順序（主武器、副武器；空的槍位略過） */
export function carriedGuns(a: ArmoryData): string[] {
  return [a.primary, a.secondary].filter((id): id is string => !!id);
}

function freshArmory(hero?: HeroId): ArmoryData {
  const ammo = Object.fromEntries(Object.values(AMMO).map((a) => [a.id, a.start])) as Record<AmmoType, number>;
  if (!hero) {
    return { owned: [...START_LOADOUT.guns, START_LOADOUT.melee], ...slotsOf(START_LOADOUT.guns), melee: START_LOADOUT.melee, ammo };
  }
  const h = getHero(hero);
  for (const [t, n] of Object.entries(h.ammo) as [AmmoType, number][]) ammo[t] = n;
  return {
    owned: [...h.guns, h.melee],
    ...slotsOf(h.guns),
    melee: h.melee,
    ammo,
    ...(h.infinitePistol ? {} : { finitePistol: true }),
  };
}

export interface SavedBuilding {
  slot: string;
  kind: BuildingKind;
  level: number;
  hp: number;
}

const SAVE_KEY = 'llo-save';
const SAVE_VERSION = 6;

function fresh(hero: HeroId = 'soldier'): GameStateData {
  const story = freshStory(hero);
  const supplies = freshSupplies();
  for (const [k, n] of Object.entries(getHero(hero).supplies) as [SupplyId, number][]) supplies[k] = n;
  return {
    version: SAVE_VERSION,
    hero,
    day: 1,
    baseHp: 100,
    baseMaxHp: 100,
    barricadeMaxHp: BARRICADE_LEVELS[0].maxHp,
    armory: freshArmory(hero),
    scrap: ECONOMY.startScrap,
    barricadeHp: BARRICADE_LEVELS[0].maxHp,
    barricadeLevel: 1,
    buildings: [],
    // 開局只有主角一人：夥伴要靠主線與探索救回來
    crew: [],
    supplies,
    dayTime: EXPLORE_TIME.slotsPerDay,
    exploredToday: [],
    intel: rollIntel(1, openZones(story, hero)),
    story,
    explored: {},
    supplyCap: {},
    stagesSeen: [],
    campaign: hero === 'lucky' ? 'lucky' : hero === 'student' ? 'akai' : 'mark',
    resume:
      hero === 'lucky'
        ? { scene: 'interior', building: 'market', intro: true }
        : hero === 'student'
          ? { scene: 'prologue' }
          : { scene: 'assault', segment: 0 },
    flags: { buildSeen: false, firstNightDone: false },
  };
}

function freshSupplies(): Record<SupplyId, number> {
  return Object.fromEntries(Object.values(SUPPLIES).map((s) => [s.id, s.start])) as Record<SupplyId, number>;
}

/** 路線上已經開放的段落裡，所有能搜刮的區域 */
function openZones(story: StoryProgress, hero: HeroId): string[] {
  const done = story.chapter >= chaptersFor(hero).length;
  return ROUTE_NODES.filter((n) => stageOpen(n.stage, story.chapter, hero, done)).map((n) => n.zone);
}

/** 每天隨機挑一個已解鎖的區域發生特殊狀況 */
function rollIntel(day: number, open: string[]): GameStateData['intel'] {
  const zones = ZONES.filter((z) => z.unlockDay <= day && open.includes(z.id));
  const kinds = Object.keys(INTEL) as IntelKind[];
  if (zones.length === 0) return undefined;
  return { zone: zones[Math.floor(Math.random() * zones.length)].id, kind: kinds[Math.floor(Math.random() * kinds.length)] };
}

class GameStateStore {
  data: GameStateData = fresh();

  /** 新遊戲（選角畫面選完呼叫） */
  reset(hero: HeroId = 'soldier'): void {
    this.data = fresh(hero);
  }

  /**
   * 好運姐篇開局：身上沒有任何槍和近戰武器（空手），子彈歸零。
   * 槍要在關卡裡撿，彈藥極少（docs/CAMPAIGNS.md §2.5）。
   */
  stripWeapons(): void {
    const a = this.data.armory;
    a.owned = [];
    a.primary = null;
    a.secondary = null;
    a.melee = 'fists';
    for (const t of Object.keys(a.ammo) as AmmoType[]) a.ammo[t] = 0;
  }

  get hero() {
    return getHero(this.data.hero);
  }

  /** 這位主角的完整主線 */
  get chapters(): Chapter[] {
    return chaptersFor(this.data.hero);
  }

  /**
   * 招募一位倖存者加入隊伍（白天探索救出時呼叫）。回傳新隊員。
   */
  // ── 主線 ──────────────────────────────────────────

  /** 目前進行中的章節（主線完成後為 undefined） */
  get chapter(): Chapter | undefined {
    return this.chapters[this.data.story.chapter];
  }

  /** 這章今天能不能觸發（天數到了沒） */
  chapterReady(): boolean {
    const c = this.chapter;
    return !!c && this.data.day >= c.minDay;
  }

  /** 這一區現在是不是主線劇情的地點 */
  isStoryZone(zoneId: string): boolean {
    return this.chapterReady() && this.chapter!.zone === zoneId;
  }

  /** 路線的第 stage 段開放了沒 */
  stageOpen(stage: number): boolean {
    const st = this.data.story;
    return stageOpen(stage, st.chapter, this.data.hero, st.chapter >= this.chapters.length);
  }

  zoneOpen(zoneId: string): boolean {
    const n = ROUTE_NODES.find((r) => r.zone === zoneId);
    return !!n && this.stageOpen(n.stage);
  }

  // ── 探索度 ──

  /** 這一區已經搜過的搜刮點 */
  exploredSpots(zoneId: string): string[] {
    return this.data.explored[zoneId] ?? [];
  }

  /** 探索度 0～1 */
  exploreProgress(zoneId: string): number {
    const z = ZONES.find((x) => x.id === zoneId);
    if (!z || z.spots.length === 0) return 0;
    const done = this.exploredSpots(zoneId).filter((id) => z.spots.some((s) => s.id === id)).length;
    return done / z.spots.length;
  }

  /** 平安回到據點：這趟走過的搜刮點記成搜過 */
  markExplored(zoneId: string, spotIds: string[]): void {
    const list = (this.data.explored[zoneId] ??= []);
    for (const id of spotIds) if (!list.includes(id)) list.push(id);
  }

  /** 用品上限（含永久加成） */
  supplyMax(id: SupplyId): number {
    return SUPPLIES[id].max + (this.data.supplyCap[id] ?? 0);
  }

  /** 完成目前這一章：開放區域。回傳完成的章節 */
  completeChapter(): Chapter | undefined {
    const c = this.chapter;
    if (!c) return undefined;
    const st = this.data.story;
    for (const z of c.openZones) if (!st.zones.includes(z)) st.zones.push(z);
    st.chapter++;
    return c;
  }

  /** 還沒播過的開場：序章 → 目前章節（天數到了才播） */
  pendingIntro(): 'prologue' | Chapter | null {
    const st = this.data.story;
    if (st.introSeen === 0) return 'prologue';
    if (st.introSeen <= st.chapter + 1 && this.chapterReady()) return this.chapter!;
    return null;
  }

  markIntroSeen(): void {
    const st = this.data.story;
    st.introSeen = st.introSeen === 0 ? 1 : st.chapter + 2;
  }

  recruit(role: CompanionRole, name?: string, seed = randomSeed()): CrewMember {
    const crew = this.data.crew;
    const id = `crew-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`;
    // 長相、屬性、特質都由種子隨機產生
    const member = makeCrewMember(id, role, seed, crew.map((c) => c.name), name);
    // 出戰名額滿了：新人先待命，到名冊裡再換上場
    if (deployedCrew(crew).length >= MAX_DEPLOYED) member.standby = true;
    crew.push(member);
    // 有些倖存者帶著自己的武器加入（出身決定是什麼）；已經有同型號就不重複
    const kit = BACKGROUND_BY_ID[member.background]?.kit;
    if (kit && seed % 2 === 0 && !this.owns(kit) && getWeapon(kit)) {
      this.data.armory.owned.push(kit);
      member.weaponId = kit;
    }
    return member;
  }

  // ── 白天探索 ──────────────────────────────────────

  /** 新的一天：時段補滿、換情報、負傷隊員休養一天 */
  startNewDay(): void {
    const d = this.data;
    d.dayTime = EXPLORE_TIME.slotsPerDay;
    if (d.route) d.route.hours = DAY_HOURS;
    d.exploredToday = [];
    d.intel = rollIntel(d.day, openZones(d.story, d.hero));
    for (const c of d.crew) if (c.injuredDays) c.injuredDays = Math.max(0, c.injuredDays - 1);
    this.normalizeDeploy();
  }

  // ── 路線圖 ──────────────────────────────────────

  /** 沿路線走到相鄰的地點，扣掉路程時數；據點會記成「最後經過的據點」 */
  travel(to: string, hours: number): void {
    const r = this.data.route;
    if (!r) return;
    r.node = to;
    r.hours = Math.max(0, r.hours - hours);
    if (getNode(to)?.kind === 'outpost') r.lastOutpost = to;
  }

  /** 現在所有建築拆掉能退回多少（換據點面板預覽用，和 settleAt 實際入帳一致） */
  buildingRefundTotal(): number {
    return this.data.buildings.reduce((a, b) => a + refundFor(b.kind, b.level), 0);
  }

  /**
   * 在這個據點過夜。換了據點的話，舊據點的建築拆掉、退回投入的 80%（ECONOMY.refundRatio），
   * 路障重新架（不帶走升級——這是換據點的主要成本，所以建築退款不再只給一半）。
   * 回傳退回的廢料（沒換據點是 0）。
   */
  settleAt(nodeId: string): number {
    const d = this.data;
    const node = getNode(nodeId);
    if (!node?.map) return 0;
    if (d.route) {
      d.route.node = nodeId;
      d.route.lastOutpost = nodeId;
    }
    if (d.outpostMap === node.map) return 0;
    const refund = this.buildingRefundTotal();
    d.scrap += refund;
    d.buildings = [];
    d.barricadeLevel = 1;
    d.barricadeMaxHp = BARRICADE_LEVELS[0].maxHp;
    d.barricadeHp = d.barricadeMaxHp;
    d.barricadeHpL = undefined;
    d.baseHp = d.baseMaxHp;
    d.outpostMap = node.map;
    return refund;
  }

  // ── 出戰名單 ──────────────────────────────────────

  /** 沒設待命的人超過名額時（養好傷、舊存檔），多出來的改成待命，名冊顯示和實際上場一致 */
  normalizeDeploy(): void {
    let n = 0;
    for (const c of this.data.crew) {
      if (!crewReady(c) || c.standby) continue;
      if (++n > MAX_DEPLOYED) c.standby = true;
    }
  }

  /** 名冊切換出戰／待命 */
  setDeployed(crewId: string, on: boolean): { ok: boolean; reason?: string } {
    const m = this.data.crew.find((c) => c.id === crewId);
    if (!m) return { ok: false, reason: '找不到隊員' };
    if (!on) {
      m.standby = true;
      return { ok: true };
    }
    if (!crewReady(m)) return { ok: false, reason: `${m.name} 還在養傷` };
    if (deployedCrew(this.data.crew).length >= MAX_DEPLOYED) return { ok: false, reason: `出戰最多 ${MAX_DEPLOYED} 人，先讓一位待命` };
    m.standby = false;
    // 排到已出戰的人後面，確保在名額內
    this.data.crew = [...this.data.crew.filter((c) => c !== m), m];
    this.normalizeDeploy();
    return { ok: true };
  }

  /** 把一份戰利品收進據點：彈藥、用品有上限，武器重複就換成廢料，倖存者加入隊伍 */
  addLoot(loot: Loot): { recruits: CrewMember[]; overflowScrap: number } {
    const d = this.data;
    let overflowScrap = 0;
    d.scrap += loot.scrap ?? 0;
    for (const [t, n] of Object.entries(loot.ammo ?? {}) as [AmmoType, number][]) {
      const room = AMMO[t].max - d.armory.ammo[t];
      const got = Math.min(room, n);
      d.armory.ammo[t] += got;
      // 囤滿的彈藥依盒價換成廢料
      overflowScrap += Math.floor(((n - got) / AMMO[t].box) * AMMO[t].price);
    }
    for (const [s, n] of Object.entries(loot.capUp ?? {}) as [SupplyId, number][]) d.supplyCap[s] = (d.supplyCap[s] ?? 0) + n;
    for (const [s, n] of Object.entries(loot.supplies ?? {}) as [SupplyId, number][]) {
      if (!SUPPLIES[s]) continue;
      const got = Math.min(this.supplyMax(s) - d.supplies[s], n);
      d.supplies[s] += got;
      overflowScrap += (n - got) * 8;
    }
    for (const id of loot.weapons ?? []) {
      const def = getWeapon(id);
      if (!def) continue;
      if (this.owns(id)) {
        overflowScrap += DUPLICATE_WEAPON_SCRAP;
        continue;
      }
      d.armory.owned.push(id);
      // 撿到的槍：那個槍位空著就直接帶上
      if (def.kind === 'firearm') {
        const slot = gunSlot(def);
        if (!d.armory[slot]) d.armory[slot] = id;
      }
    }
    d.scrap += overflowScrap;
    const recruits = [
      ...(loot.named ?? []).map((n) => this.recruit(n.role, n.name)),
      ...(loot.survivors ?? []).map((r) => this.recruit(r)),
    ];
    return { recruits, overflowScrap };
  }

  useSupply(id: SupplyId): boolean {
    if (this.data.supplies[id] <= 0) return false;
    this.data.supplies[id]--;
    return true;
  }

  // ── 軍械庫 ──────────────────────────────────────────

  owns(id: string): boolean {
    return this.data.armory.owned.includes(id);
  }

  /** 買一盒彈藥；回傳實際買到幾發（滿了就 0） */
  buyAmmo(type: AmmoType): number {
    const def = AMMO[type];
    const a = this.data.armory;
    const room = def.max - a.ammo[type];
    if (room <= 0 || this.data.scrap < def.price) return 0;
    const n = Math.min(def.box, room);
    this.data.scrap -= def.price;
    a.ammo[type] += n;
    return n;
  }

  /** 商店買一件物資（醫療包、開鎖工具、誘餌）；回傳是否成功 */
  buySupply(id: SupplyId): boolean {
    const def = SUPPLIES[id];
    const price = SUPPLY_PRICE[id];
    if (!def || this.data.supplies[id] >= this.supplyMax(id) || this.data.scrap < price) return false;
    this.data.scrap -= price;
    this.data.supplies[id]++;
    return true;
  }

  /** 帶上這把槍：放進它的槍位（主武器或副武器），原本那格的槍掛回牆上。隊員拿著的要先到名冊收回 */
  equipGun(id: string): void {
    const d = getFirearm(id);
    if (!d || !this.owns(id) || this.crewHolder(id)) return;
    this.data.armory[gunSlot(d)] = id;
  }

  /** 把槍掛回牆上（身上至少留一把槍） */
  unequipGun(id: string): void {
    const a = this.data.armory;
    if (carriedGuns(a).length <= 1) return;
    if (a.primary === id) a.primary = null;
    if (a.secondary === id) a.secondary = null;
  }

  equipMelee(id: string): void {
    if (getMelee(id) && this.owns(id) && !this.crewHolder(id)) this.data.armory.melee = id;
  }

  /** 拿著這把武器的隊員（主角或沒人拿就是 undefined） */
  crewHolder(id: string): CrewMember | undefined {
    return this.data.crew.find((c) => c.weaponId === id);
  }

  // ── 隊員配槍：一把武器同時只在一個人手上 ──────────────

  /** 誰拿著這把武器（主角回傳 'player'） */
  weaponHolder(id: string): 'player' | CrewMember | null {
    const a = this.data.armory;
    if (a.primary === id || a.secondary === id || a.melee === id) return 'player';
    return this.data.crew.find((c) => c.weaponId === id) ?? null;
  }


  /**
   * 把武器配給隊員（null = 收回，改用隨身手槍）。
   * 主角身上的會從主角那裡拿走（主角至少要留一把槍、一把近戰）；別的隊員手上的會換手。
   */
  assignWeapon(crewId: string, id: string | null): { ok: boolean; reason?: string } {
    const m = this.data.crew.find((c) => c.id === crewId);
    if (!m) return { ok: false, reason: '找不到隊員' };
    if (id === null) {
      delete m.weaponId;
      return { ok: true };
    }
    if (!this.owns(id)) return { ok: false, reason: '還沒有這把武器' };
    const can = canWield(m, id);
    if (!can.ok) return can;
    // 一把武器同時只在一個人手上：別人拿著的不能直接搶過來
    const holder = this.weaponHolder(id);
    if (holder === 'player') return { ok: false, reason: '主角正帶著這把，先到軍械庫卸下' };
    if (holder && holder !== m) return { ok: false, reason: `已經配給 ${holder.name}，先收回` };
    m.weaponId = id;
    return { ok: true };
  }

  /** 這位隊員能拿的武器：擁有、會用、而且沒在別人（主角或其他隊員）手上 */
  wieldableFor(crewId: string): string[] {
    const m = this.data.crew.find((c) => c.id === crewId);
    if (!m) return [];
    return this.data.armory.owned.filter((id) => {
      const holder = this.weaponHolder(id);
      return canWield(m, id).ok && (holder === null || holder === m);
    });
  }

  /** 夥伴永久陣亡：從隊伍移除（手上的武器由大家撿回軍械庫） */
  removeCrew(id: string): void {
    this.data.crew = this.data.crew.filter((c) => c.id !== id);
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // 隱私模式等情況寫不進去，忽略即可
    }
  }

  /** 記下繼續遊戲的落點（呼叫端接著 save()，或由場景進入時的存檔點寫入） */
  setResume(resume: ResumePoint): void {
    this.data.resume = resume;
  }

  /**
   * 入夜前快照：startNight 在留守整備、建築狀態寫回之後呼叫，接著 save()。
   * 夜晚死亡「重打今晚」與守夜中途關掉遊戲都回到這份狀態（白天布置）。
   */
  captureNightSnapshot(): void {
    this.data.resume = { scene: 'defenseDay' };
    const snap = structuredClone(this.data);
    delete snap.nightSnapshot;
    this.data.nightSnapshot = snap;
  }

  /** 還原入夜前快照（重打今晚）；沒有快照回傳 false */
  restoreNightSnapshot(): boolean {
    const snap = this.data.nightSnapshot;
    if (!snap) return false;
    this.data = normalizeSave(structuredClone(snap)) ?? structuredClone(snap);
    // 快照留著：布置完再入夜會重新拍，沒入夜就關掉也能再重打
    this.data.nightSnapshot = structuredClone(snap);
    this.normalizeDeploy();
    this.save();
    return true;
  }

  /** 刪掉存檔（好運姐篇打完「未完待續」：沒有可繼續的進度了） */
  clearSave(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // 忽略
    }
  }

  /** 只看存檔摘要（主選單「繼續」顯示、開新遊戲覆蓋確認），不動目前的遊戲狀態 */
  peekSave(): SaveSummary | null {
    const parsed = readSave();
    if (!parsed) return null;
    return {
      campaign: parsed.campaign,
      day: parsed.day,
      chapterTitle: chapterTitleOf(parsed),
      resume: parsed.resume,
    };
  }

  load(): boolean {
    const parsed = readSave();
    if (!parsed) return false;
    this.data = parsed;
    this.normalizeDeploy();
    return true;
  }
}

/** 好運姐篇的章節依建築分（序章夜市攤棚→第一章彩券行→第二章地下賭場） */
const LUCKY_CHAPTERS: Record<string, string> = {
  market: '序章　爆發當晚',
  lottery: '第一章　頭獎',
  casino: '第二章　地下賭場',
  shrine: '第三章　角頭神明廳',
  mall: '第四章　百貨大樓',
  metro: '第五章　出夜市',
};

function chapterTitleOf(d: GameStateData): string {
  if (d.campaign === 'lucky') return LUCKY_CHAPTERS[d.resume.building ?? 'market'] ?? '好運姐篇';
  if (d.campaign === 'mark') return ['街口據點', '車陣防線', '霧巢'][d.resume.segment ?? 0] ?? '進攻';
  if (d.resume.scene === 'prologue') return '序章　殺出校園';
  const chapters = chaptersFor(d.hero);
  return chapters[d.story.chapter]?.title ?? '主線完成';
}

function readSave(): GameStateData | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return normalizeSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * 存檔欄位補齊與防呆：缺欄位給安全預設、不崩潰（開發階段不保證舊存檔能玩，
 * 但主選單至少不能因為一份壞存檔掛掉）。版本不同就當作沒有存檔。
 */
function normalizeSave(raw: unknown): GameStateData | null {
  if (!raw || typeof raw !== 'object') return null;
  const parsed = raw as GameStateData;
  // 開發中不做舊存檔轉換：版本不同就當作沒有存檔（v6：槍改成主武器＋副武器兩格）
  if (parsed.version !== SAVE_VERSION) return null;
  parsed.hero = parsed.hero === 'student' || parsed.hero === 'lucky' ? parsed.hero : 'soldier';
  parsed.day = Math.max(1, Math.floor(num(parsed.day, 1)));
  parsed.baseMaxHp = Math.max(1, num(parsed.baseMaxHp, 100));
  parsed.baseHp = Math.min(parsed.baseMaxHp, Math.max(0, num(parsed.baseHp, parsed.baseMaxHp)));
  parsed.barricadeLevel = Math.min(BARRICADE_LEVELS.length, Math.max(1, Math.floor(num(parsed.barricadeLevel, 1))));
  parsed.barricadeMaxHp = Math.max(1, num(parsed.barricadeMaxHp, BARRICADE_LEVELS[parsed.barricadeLevel - 1].maxHp));
  parsed.barricadeHp = Math.max(0, num(parsed.barricadeHp, parsed.barricadeMaxHp));
  if (parsed.barricadeHpL !== undefined) parsed.barricadeHpL = Math.max(0, num(parsed.barricadeHpL, parsed.barricadeMaxHp));
  parsed.scrap = Math.max(0, num(parsed.scrap, 0));
  parsed.buildings = (Array.isArray(parsed.buildings) ? parsed.buildings : []).filter(
    (b) => b && typeof b.slot === 'string' && !!BUILDINGS[b.kind] && Number.isFinite(b.level) && Number.isFinite(b.hp),
  );
  if (!parsed.armory || typeof parsed.armory !== 'object') parsed.armory = freshArmory(parsed.hero);
  parsed.armory.owned = Array.isArray(parsed.armory.owned) ? parsed.armory.owned.filter((id) => !!getWeapon(id)) : [];
  parsed.armory.primary = parsed.armory.primary && getFirearm(parsed.armory.primary) ? parsed.armory.primary : null;
  parsed.armory.secondary = parsed.armory.secondary && getFirearm(parsed.armory.secondary) ? parsed.armory.secondary : null;
  if (!getMelee(parsed.armory.melee)) parsed.armory.melee = freshArmory(parsed.hero).melee;
  parsed.armory.ammo ??= {} as Record<AmmoType, number>;
  // 之後新增的彈種：補 0
  for (const t of Object.keys(AMMO) as AmmoType[]) parsed.armory.ammo[t] = Math.max(0, num(parsed.armory.ammo[t], 0));
  if (!Array.isArray(parsed.crew)) parsed.crew = [];
  // 舊隊員沒有外觀與能力：用 id 固定種子補上；缺 id/名字/職業的殘缺紀錄直接丟掉，
  // 不然 upgradeCrewMember 會丟例外、整份存檔被 readSave 當壞檔（tests/save.test.ts）
  parsed.crew = parsed.crew
    .filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && (c.role === 'shooter' || c.role === 'medic' || c.role === 'engineer'))
    .map((c) => upgradeCrewMember(c));
  // 主線之前的存檔：當作主線已完成
  if (!parsed.story || typeof parsed.story !== 'object') parsed.story = finishedStory();
  parsed.story.chapter = Math.max(0, Math.floor(num(parsed.story.chapter, 0)));
  parsed.story.zones = Array.isArray(parsed.story.zones) ? parsed.story.zones : [];
  parsed.story.introSeen = Math.max(0, Math.floor(num(parsed.story.introSeen, 0)));
  // 探索模式之前的存檔：補上用品、時段
  if (!parsed.supplies || typeof parsed.supplies !== 'object') parsed.supplies = freshSupplies();
  for (const s of Object.keys(SUPPLIES) as SupplyId[]) parsed.supplies[s] = Math.max(0, num(parsed.supplies[s], 0));
  // 手榴彈已移除：舊存檔裡的數量直接丟掉
  for (const k of Object.keys(parsed.supplies)) if (!(k in SUPPLIES)) delete (parsed.supplies as Record<string, number>)[k];
  parsed.dayTime = Math.max(0, num(parsed.dayTime, EXPLORE_TIME.slotsPerDay));
  parsed.exploredToday = Array.isArray(parsed.exploredToday) ? parsed.exploredToday : [];
  parsed.explored = parsed.explored && typeof parsed.explored === 'object' ? parsed.explored : {};
  parsed.supplyCap = parsed.supplyCap && typeof parsed.supplyCap === 'object' ? parsed.supplyCap : {};
  parsed.stagesSeen = Array.isArray(parsed.stagesSeen) ? parsed.stagesSeen : [];
  if (parsed.route && (typeof parsed.route.node !== 'string' || !getNode(parsed.route.node))) delete parsed.route;
  if (parsed.route) parsed.route.hours = Math.max(0, num(parsed.route.hours, DAY_HOURS));
  // 篇章／落點／教學旗標（這批新增）：缺了就從既有欄位推測
  parsed.campaign = parsed.campaign === 'lucky' || parsed.campaign === 'mark' || parsed.campaign === 'akai' ? parsed.campaign : parsed.hero === 'lucky' ? 'lucky' : parsed.hero === 'student' ? 'akai' : 'mark';
  if (!parsed.resume || typeof parsed.resume !== 'object' || !['prologue', 'exploreMap', 'defenseDay', 'interior', 'assault'].includes(parsed.resume.scene)) {
    parsed.resume =
      parsed.campaign === 'lucky'
        ? { scene: 'interior', building: 'market', intro: true }
        : parsed.campaign === 'mark'
          ? { scene: 'assault', segment: 0 }
          : parsed.route
          ? { scene: 'exploreMap' }
          : { scene: 'prologue' };
  }
  if (!parsed.flags || typeof parsed.flags !== 'object') {
    // 沒有旗標的舊存檔：第 3 天起代表已經撐過一夜（序章結束第 2 天、第一場防守在第 2 天夜裡），
    // 蓋過建築代表進過布置；不要讓老玩家重吃教學夜
    parsed.flags = { buildSeen: parsed.buildings.length > 0 || parsed.day >= 3, firstNightDone: parsed.day >= 3 };
  }
  parsed.flags.buildSeen = !!parsed.flags.buildSeen;
  parsed.flags.firstNightDone = !!parsed.flags.firstNightDone;
  parsed.flags.gunHintSeen = !!parsed.flags.gunHintSeen;
  // 快照本身不該再帶快照；壞掉的快照直接丟掉（重打今晚不可用而已）
  if (parsed.nightSnapshot) {
    const snap = normalizeSave({ ...parsed.nightSnapshot, nightSnapshot: undefined });
    if (snap) parsed.nightSnapshot = snap;
    else delete parsed.nightSnapshot;
  }
  return parsed;
}

export const GameState = new GameStateStore();
