import {
  Run, AttackCard, ExecuteCard, RecklessCard, BlockCard, HealCard, DrawCard, ManaCard, BuffCard, MultiHitCard, HybridCard, RecursionCard, LifestealCard, StatusCard, CardLibrary, DungeonMap, LEVELS, Profile, ROLES, type Role,
  type Card, type Combatant, type Enemy, type GameEvent, type Mode,
} from '../logic.js';

export interface Stat { hp: number; block: number; alive: boolean }
export interface Pop { id: number; target: Combatant; text: string; kind: 'dmg' | 'block' | 'heal' }
export interface LogLine { id: number; text: string; kind: string }
type Stats = Map<Combatant, Stat>;
interface Step { wait: number; stats: Stats; event: GameEvent }

const SAVE_KEY = 'acs-crawlers.save', NAME_KEY = 'acs-crawlers.name', PROFILE_KEY = 'acs-crawlers.profile', ROLE_KEY = 'acs-crawlers.role';
const drop = (k: string) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } };
const loadProfile = () => { try { return new Profile(JSON.parse(read(PROFILE_KEY) ?? 'null')); } catch { return new Profile(); } };
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

/** Bridges the mutable domain model to React. Domain events are replayed as timed steps so every hit is visible. */
export class Game {
  run!: Run;
  mode: Mode | 'title' = 'title'; // the mode on screen; lags behind run.mode while steps replay
  busy = false;
  enemyPhase = false;
  selected: Enemy | null = null;
  stats: Stats = new Map();
  pops: Pop[] = [];
  log: LogLine[] = [];
  acting: Enemy | null = null;
  hits = new Map<Combatant, number>();
  deaths = new Map<Combatant, number>();
  shake = 0;
  healFlash = 0;
  banner: { id: number; text: string } | null = null;
  toast: { id: number; text: string } | null = null;
  call: { id: number; text: string; kind: string } | null = null; // turn announcements
  flying: { id: number; card: Card } | null = null;               // the card just played
  epoch = 0; // changes when the camera must snap (new run / floor)
  private version = 0;
  private nextId = 1;
  private subs = new Set<() => void>();
  private queue: Step[] = [];
  private pendingCards: { card: Card; target: Enemy | null }[] = [];
  private generation = 0;

  profile = loadProfile();
  role: Role = ROLES.find(r => r.key === read(ROLE_KEY)) ?? ROLES[0];
  chooseRole(r: Role) { this.role = r; write(ROLE_KEY, r.key); this.reset(); this.notify(); }
  banked = 0; // coins paid out when the last run ended
  buy(k: string) { if (this.profile.buy(k)) this.keepProfile(); }
  refund() { this.profile.refund(); this.keepProfile(); }
  private keepProfile() { write(PROFILE_KEY, JSON.stringify(this.profile)); if (this.mode === 'title') this.reset(); this.notify(); }
  constructor() { this.name = read(NAME_KEY) ?? ''; this.reset(); }
  name: string;
  get hasSave() { return read(SAVE_KEY) !== null; }
  rename(name: string) { this.name = name.slice(0, 14); write(NAME_KEY, this.name); this.notify(); }
  save = () => {
    if (this.mode !== 'explore' || this.busy) return;
    this.notice(write(SAVE_KEY, JSON.stringify(this.run)) ? 'บันทึกเกมแล้ว' : 'เบราว์เซอร์นี้บันทึกไม่ได้');
    this.notify();
  };
  load = () => {
    try {
      const run = Run.fromJSON(JSON.parse(read(SAVE_KEY) ?? 'null'));
      this.reset(run);
      this.mode = 'explore'; this.name = run.player.name; this.setBanner(run.floor);
    } catch { this.loadError = 'เปิดเซฟไม่ได้ ไฟล์อาจเสียหาย'; }
    this.notify();
  };
  loadError = '';
  levelUps = 0;
  private notice(text: string) { this.toast = { id: this.nextId++, text }; }

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  snapshot = () => this.version;
  private notify() { this.version++; this.subs.forEach(f => f()); }

  private reset(run = new Run({ profile: this.profile, role: this.role })) {
    this.generation++;
    this.queue = [];
    this.pendingCards = [];
    this.run = run;
    this.loadError = ''; this.levelUps = 0;
    this.run.on(this.capture);
    Object.assign(this, { busy: false, enemyPhase: false, selected: null, pops: [], log: [], acting: null, toast: null, banner: null, call: null, flying: null });
    this.stats = this.readStats();
    this.hits.clear(); this.deaths.clear();
    this.epoch++;
    this.look();
  }
  start = () => { this.reset(); this.run.player.name = this.name.trim() || 'นักศึกษา'; this.mode = 'explore'; this.setBanner(1); this.notify(); };
  toTitle = () => { this.reset(); this.mode = 'title'; this.notify(); };

  private readStats(): Stats {
    const m: Stats = new Map();
    for (const c of [this.run.player, ...(this.run.combat?.enemies ?? [])]) m.set(c, { hp: c.hp, block: c.block, alive: c.alive });
    return m;
  }
  stat(c: Combatant): Stat { return this.stats.get(c) ?? { hp: c.hp, block: c.block, alive: c.alive }; }

  private capture = (event: GameEvent) => {
    const wait = !this.enemyPhase ? 0 : event.type === 'enemyAct' ? 420 : event.type === 'damage' || event.type === 'block' ? 220 : 0;
    this.queue.push({ wait, stats: this.readStats(), event });
  };
  private perform(fn: () => void, played = false) {
    if (this.busy) return;
    this.busy = true;
    try { fn(); } catch (e) { this.say('⚠ ' + (e as Error).message, 'warn'); }
    void this.drain(played);
  }
  private async drain(played: boolean) {
    const gen = this.generation;
    const fight = this.mode === 'combat';
    const stale = async (ms: number) => { await new Promise(r => setTimeout(r, ms)); return gen !== this.generation; };
    while (this.queue.length) {
      const s = this.queue.shift()!;
      if (s.wait) { this.notify(); if (await stale(s.wait)) return; }
      this.stats = s.stats;
      this.apply(s.event);
    }
    this.notify();
    if (fight && await stale(this.run.mode !== 'combat' ? 900 : this.enemyPhase ? 380 : 60)) return;
    this.acting = null; this.enemyPhase = false; this.busy = false;
    this.stats = this.readStats();
    const ended = this.mode !== this.run.mode && (this.run.mode === 'won' || this.run.mode === 'lost');
    this.mode = this.run.mode;
    if (ended) { // pay out once: the save goes away so a run cannot be cashed in twice
      this.banked = this.run.player.coins;
      this.profile.earn(this.banked); this.keepProfile(); drop(SAVE_KEY);
    }
    if (this.run.combat && !this.selected?.alive) this.selected = this.run.combat.livingEnemies[0] ?? null;
    if (this.mode === 'explore') this.look();
    if (this.mode !== 'combat') this.pendingCards = [];
    if (played && this.playPendingCard()) return;
    this.notify();
    if (played && this.outOfMoves) {
      const turn = this.run.combat!.turn;
      if (await stale(700)) return;
      if (this.outOfMoves && this.run.combat?.turn === turn) this.endTurn(true);
    }
  }
  /** True when no card in hand can be paid for. A 0-cost card keeps the turn open. */
  get outOfMoves() {
    const { player, combat } = this.run;
    return this.mode === 'combat' && !this.busy && !!combat && !combat.result && !player.deck.hand.some(c => c.cost <= player.mana);
  }

  private announce(text: string, kind: string) { this.call = { id: this.nextId++, text, kind }; }
  private say(text: string, kind = '') { this.log = [...this.log.slice(-79), { id: this.nextId++, text, kind }]; }
  private setBanner(floor: number) { this.banner = { id: this.nextId++, text: `ชั้น ${floor} ${LEVELS[floor - 1].name}` }; this.say(`ขึ้นสู่ชั้นที่ ${floor}`, 'head'); }
  private pop(target: Combatant, text: string, kind: Pop['kind']) {
    this.pops = [...this.pops.slice(-11), { id: this.nextId++, target, text, kind }];
  }
  private apply(e: GameEvent) {
    const n = e.target?.name, now = performance.now(), me = this.run.player;
    switch (e.type) {
      case 'floor': this.epoch++; this.setBanner(e.floor!); break;
      case 'combatStart': this.say('เข้าสู่การต่อสู้!', 'head'); this.selected = null; this.pops = []; break;
      case 'turn': this.say(`เทิร์น ${e.turn}`, 'head'); this.announce('ตาของคุณ', 'mine'); break;
      case 'play': this.flying = { id: this.nextId++, card: e.card! }; this.say(`ใช้ ${e.card!.name}${e.hit ? ` · คอมโบ x${e.mult}` : ''}`, e.hit ? 'gold' : ''); break;
      case 'enemyAct': this.acting = e.enemy!; this.say(`${e.enemy!.name}: ${e.enemy!.intent?.label}`, 'gold'); break;
      case 'damage':
        this.say(`${n} ${e.amount ? `เสีย ${e.amount} HP` : 'กันได้หมด'}${e.absorbed ? ` (เกราะกัน ${e.absorbed})` : ''}`, e.target === me ? 'bad' : '');
        this.pop(e.target!, e.amount ? `-${e.amount}` : 'กันได้', e.amount ? 'dmg' : 'block');
        this.hits.set(e.target!, now);
        if (e.target === me && e.amount) this.shake++;
        break;
      case 'block': this.say(`${n} ได้เกราะ ${e.amount}`); this.pop(e.target!, `เกราะ +${e.amount}`, 'block'); break;
      case 'heal':
        if (e.source === 'coffee') this.toast = { id: this.nextId++, text: e.amount ? `กาแฟจากตู้ฟื้นพลัง +${e.amount} HP` : 'HP เต็มอยู่แล้ว' };
        if (e.amount) {
          this.say(`${n} ฟื้น ${e.amount} HP`, 'good');
          this.pop(e.target!, `ฟื้น HP +${e.amount}${e.source === 'victory' ? ' หลังชนะ' : ''}`, 'heal');
          if (e.target === me) this.healFlash++;
        }
        break;
      case 'draw': this.say(`จั่วเพิ่ม ${e.amount} ใบ`); break;
      case 'mana': this.say(`ได้พลังงาน +${e.amount}`); break;
      case 'selfHit': this.say(`เสีย HP ${e.amount} จากการโต้รุ่ง`, 'bad'); this.pop(me, `-${e.amount}`, 'dmg'); this.shake++; break;
      case 'death': this.deaths.set(e.target!, now); this.say(`${n} พ่ายแพ้`, 'bad'); break;
      case 'xp': this.say(`ได้ ${e.amount} XP`, 'good'); break;
      case 'levelUp': this.levelUps++; this.say(`เลเวลอัป! เลเวล ${e.amount}`, 'head'); this.announce(`เลเวล ${e.amount}!`, 'lvl'); break;
      case 'reward': this.say('เลเวลอัป! เลือกการ์ด', 'head'); break;
      case 'locker': this.say(`ล็อกเกอร์: ${({ gift: 'การ์ดฟรี', hack: 'แฮ็ก', upgrade: 'อัปเกรด' } as Record<string, string>)[e.source as string]}!`, 'head'); break;
      case 'coins': this.say(`ได้ ${e.amount} เหรียญ`, 'gold'); this.notice(`+${e.amount} เหรียญ`); break;
      case 'buff': this.say(`ดาเมจ +${e.amount}%`, 'good'); this.pop(me, `+${e.amount}%`, 'heal'); break;
      case 'companion': this.say(`${e.companion!.name} มาช่วย!`, 'gold'); this.notice(`${e.companion!.name} มาช่วย!`); break;
      case 'hack': this.say(`ใส่ ${e.card!.hack!.name} ใน ${e.card!.name}`, 'good'); this.notice(`${e.card!.name} ได้ ${e.card!.hack!.name}`); break;
      case 'status': this.say(`${n} ${e.status === 'weak' ? 'อ่อนแรง' : 'เปราะบาง'} ${e.amount} เทิร์น`, 'gold'); this.pop(e.target!, e.status === 'weak' ? 'อ่อนแรง' : 'เปราะบาง', 'block'); break;
      case 'evolve': this.say(`วิวัฒนาการเป็น ${e.card!.name}!`, 'head'); this.notice(`ได้ ${e.card!.name}!`); break;
      case 'victory': this.say('สอบผ่านแล้ว!', 'head'); break;
    }
  }

  /** Reveal what the player can see: the corridor ahead, plus nearby floor with a clear line of sight. */
  private look() {
    const { map, x, y, dir } = this.run, [dx, dy] = DungeonMap.DIRS[dir];
    for (let d = 0; d <= 7 && !map.isWall(x + dx * d, y + dy * d); d++) map.markSeen(x + dx * d, y + dy * d);
    for (let ty = y - 4; ty <= y + 4; ty++) for (let tx = x - 4; tx <= x + 4; tx++) {
      if (map.isWall(tx, ty) || (tx - x) * dx + (ty - y) * dy < 0) continue;
      const n = Math.max(Math.abs(tx - x), Math.abs(ty - y)) * 3;
      let clear = true;
      for (let i = 1; i < n && clear; i++) clear = !map.isWall(Math.round(x + ((tx - x) * i) / n), Math.round(y + ((ty - y) * i) / n));
      if (clear) map.markSeen(tx, ty);
    }
  }
  move(sign: 1 | -1) { if (this.mode === 'explore') this.perform(() => { this.run.move(sign); }); }
  turn(d: 1 | -1) { if (this.mode === 'explore') this.perform(() => this.run.turn(d)); }
  play(i: number) {
    const card = this.run.player.deck.hand[i];
    if (card) this.requestCard(card);
  }
  requestCard(card: Card) {
    if (this.mode !== 'combat' || this.run.mode !== 'combat' || this.enemyPhase) return;
    const { deck, mana } = this.run.player;
    if (card.cost > mana || !deck.hand.includes(card) || this.pendingCards.some(queued => queued.card === card)) return;
    this.pendingCards.push({ card, target: this.selected });
    if (!this.busy) this.playPendingCard();
  }
  private playPendingCard(): boolean {
    const { player } = this.run;
    let pending: (typeof this.pendingCards)[number] | undefined;
    while ((pending = this.pendingCards.shift())) {
      const { card, target } = pending;
      const index = player.deck.hand.indexOf(card);
      if (index < 0 || card.cost > player.mana) continue;
      this.perform(() => this.run.playCard(index, target), true);
      return true;
    }
    return false;
  }
  endTurn(auto = false) {
    if (this.mode !== 'combat' || this.busy) return;
    this.pendingCards = [];
    this.enemyPhase = true;
    this.announce(auto ? 'พลังงานหมด จบเทิร์น' : 'ตาของศัตรู', 'foe');
    this.perform(() => this.run.endTurn());
  }
  pick(i: number | null) { if (this.mode === 'reward') this.perform(() => this.run.pickReward(i)); }
  chooseHack(i: number) { if (this.mode === 'hack') this.perform(() => this.run.chooseHack(i)); }
  applyHack(card: Card | null) { if (this.mode === 'hack') this.perform(() => card ? this.run.applyHack(card) : this.run.skipHack()); }
  takeGift(t: boolean) { if (this.mode === 'gift') this.perform(() => this.run.takeGift(t)); }
  takeUpgrade(t: boolean) { if (this.mode === 'upgrade') this.perform(() => this.run.takeUpgrade(t)); }
  select(e: Enemy) { if (e.alive && !this.busy) { this.selected = e; this.notify(); } }
  cycleTarget() {
    const l = this.run.combat?.livingEnemies;
    if (this.mode === 'combat' && l?.length) this.select(l[(l.indexOf(this.selected!) + 1) % l.length]);
  }
}

/** What reaching this level unlocked, for the level-up screen. */
export function unlocksAt(level: number) {
  const out: string[] = [];
  for (const cost of [2, 3, 4, 5]) if (CardLibrary.unlockLevel(cost) === level) out.push(`ปลดล็อกการ์ดพลังงาน ${cost}`, 'พลังงานสูงสุด +1');
  return out;
}

/** What a card will actually do right now, combo bonus included. */
export function preview(card: Card, game: Game, inCombat = true) {
  const combo = game.run.player.combo, combos = inCombat && (card.wild ? combo.nextCost !== null : card.cost === combo.nextCost);
  const chain = card.wild ? 1 : combos ? combo.multiplier + 1 : 1;
  const mult = inCombat && game.run.combat ? game.run.combat.multFor(card, chain) : card.hack?.scale() ?? 1;
  let base = 0, unit = '', note = '';
  if (card instanceof AttackCard) {
    base = card.dmg; unit = 'ดาเมจ';
    note = card instanceof RecklessCard ? `เสีย HP ${card.selfCost}`
      : card instanceof ExecuteCard ? 'x2 ถ้า HP ≤ 50%' : card.all ? 'โดนทุกตัว' : card.pierce ? 'ทะลุเกราะ'
      : card instanceof MultiHitCard ? `x${card.hits} ครั้ง` : card instanceof HybridCard ? `เกราะ ${Math.round(card.guard * mult)}` : card instanceof LifestealCard ? 'ฟื้น HP ครึ่งหนึ่ง' : card instanceof RecursionCard ? `+${card.per} ต่อข้อคอมโบ` : '';
  } else if (card instanceof BlockCard) { base = card.v; unit = 'เกราะ'; }
  else if (card instanceof HealCard) { base = card.v; unit = 'ฟื้น HP'; }
  else if (card instanceof DrawCard) { base = card.n; unit = 'จั่วการ์ด'; }
  else if (card instanceof ManaCard) { base = card.n; unit = 'ได้พลังงาน'; }
  else if (card instanceof BuffCard) { base = card.pct; unit = '% ดาเมจ'; note = 'ทั้งการต่อสู้'; }
  else if (card instanceof StatusCard) { base = card.turns; unit = 'เทิร์น'; note = (card.status === 'weak' ? 'ตีเบาลง 40%' : 'โดนแรงขึ้น 50%') + (card.all ? ' ทุกตัว' : ''); }
  else if (card.type === 'friend') note = card.key === 'coder' ? 'การ์ดแดง: ตี 3' : card.key === 'barista' ? 'การ์ดม่วง: พลัง 1' : 'การ์ดฟ้า: เกราะ 3';
  else if (card.wild) note = 'แทนค่าถัดไป';
  let raw = inCombat && card instanceof AttackCard && !card.all && game.selected ? card.damageFor(game.selected) : base;
  if (inCombat && card instanceof RecursionCard) raw = card.dmg + card.per * (combos ? combo.level + 1 : 0);
  let value = card instanceof StatusCard ? base : Math.round(raw * mult);
  if (inCombat && card instanceof AttackCard && !card.all && game.selected && game.selected.vuln > 0) value = Math.round(value * 1.5);
  return { value, boosted: value > base, unit, note, combos };
}
