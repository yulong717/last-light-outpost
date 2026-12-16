import { INTERIORS, type InteriorBuilding, type InteriorRoom, getRoom } from '../data/interiors';
import { GameState, type ArmoryData } from '../state/GameState';

/** 一個房間被改變過的狀態（霧屍死活、開過的東西、燈） */
interface RoomMemory {
  /** 死掉的霧屍（sleepers 的索引） */
  dead: number[];
  /** 用過的東西、開過的鎖（fixture／passage 的 id） */
  used: string[];
  /** 燈開著（有電時） */
  lightOn?: boolean;
  /** 霧屍被收音機引到哪（x）；沒有就照原本的位置 */
  lured?: Record<number, number>;
  /** 好運巧合撞爛的車停在哪（luck id → 車頭 x） */
  wrecks?: Record<string, number>;
}

interface Snapshot {
  room: string;
  x: number;
  items: string[];
  power: boolean;
  rooms: Record<string, RoomMemory>;
  /** 身上的槍與子彈（關卡中途撿的槍、打掉的子彈，倒下要還原） */
  armory: ArmoryData;
  /** 霧往上漲的進度（第四章百貨；倒下回存檔點一起還原） */
  fogT: number;
  fogStage: number;
}

/**
 * 一趟室內關卡的狀態（好運姐篇）：現在在哪個房間、關卡道具欄、每個房間記住的變化、存檔點。
 * 霧屍死了就不會再出現；倒下回到最後一個存檔點的狀態。
 */
export class InteriorRun {
  static current: InteriorRun | null = null;

  readonly b: InteriorBuilding;
  room: string;
  /** 進房間時站的 x */
  x: number;
  items = new Set<string>();
  power: boolean;
  hp = 0;
  kills = 0;
  /** 霧往上漲：累計秒數與已漲層數（building.fogRise；0＝還沒漲） */
  fogT = 0;
  fogStage = 0;
  /** 去過的房間（平面圖只畫去過的和相鄰的） */
  seen = new Set<string>();
  private rooms: Record<string, RoomMemory> = {};
  private save?: Snapshot;

  constructor(buildingId: string) {
    this.b = INTERIORS[buildingId];
    this.room = this.b.start.room;
    this.x = this.b.start.x;
    this.power = this.b.power;
  }

  get current(): InteriorRoom {
    return getRoom(this.b, this.room);
  }

  get hasGoal(): boolean {
    return this.items.has(this.b.goal);
  }

  /** 這一層被霧淹了沒（霧從最低層往上漲：stage 1 淹最低層、stage 2 再上一層…） */
  fogged(floor: number): boolean {
    if (!this.b.fogRise || this.fogStage <= 0) return false;
    const floors = [...new Set(this.b.rooms.map((r) => r.floor))].sort((a, z) => a - z);
    return floors.indexOf(floor) < this.fogStage;
  }

  mem(room = this.room): RoomMemory {
    return (this.rooms[room] ??= { dead: [], used: [] });
  }

  isUsed(id: string, room = this.room): boolean {
    return this.mem(room).used.includes(id);
  }

  use(id: string, room = this.room): void {
    const m = this.mem(room);
    if (!m.used.includes(id)) m.used.push(id);
  }

  /** 拿掉一個用過記號（順序機關點錯要全部熄掉重來） */
  unuse(id: string, room = this.room): void {
    const m = this.mem(room);
    m.used = m.used.filter((u) => u !== id);
  }

  /** 這個房間的燈現在亮不亮（沒電一律不亮） */
  lit(room = this.room): boolean {
    if (!this.power) return false;
    const m = this.mem(room);
    return m.lightOn ?? getRoom(this.b, room).lit;
  }

  /** 進到某個房間 */
  enter(room: string, x: number): void {
    this.room = room;
    this.x = x;
    this.seen.add(room);
    if (getRoom(this.b, room).checkpoint) this.checkpoint();
  }

  checkpoint(): void {
    this.save = {
      room: this.room,
      x: this.x,
      items: [...this.items],
      power: this.power,
      rooms: JSON.parse(JSON.stringify(this.rooms)),
      armory: JSON.parse(JSON.stringify(GameState.data.armory)),
      fogT: this.fogT,
      fogStage: this.fogStage,
    };
  }

  /** 倒下：回到最後的存檔點 */
  restore(): void {
    const s = this.save;
    if (!s) return;
    this.room = s.room;
    this.x = s.x;
    this.items = new Set(s.items);
    this.power = s.power;
    this.rooms = JSON.parse(JSON.stringify(s.rooms));
    GameState.data.armory = JSON.parse(JSON.stringify(s.armory));
    this.fogT = s.fogT ?? 0;
    this.fogStage = s.fogStage ?? 0;
  }
}
