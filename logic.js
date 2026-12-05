/* =====================================================================
 *  ACS CRAWLERS — deck-building dungeon crawler (OOP domain logic, no DOM)
 *
 *  Card (abstract)         AttackCard ─ ExecuteCard / RecklessCard
 *                          BlockCard / HealCard / DrawCard / ManaCard
 *  Combatant (abstract)    Player  |  Enemy ─ SyntaxBug / GhostTeammate / DeadlineDemon / FinalExam
 *  Intent (abstract)       AttackIntent / BlockIntent / DrainIntent        (Strategy)
 *  MapEntity (abstract)    EnemyGroup / Locker / CoffeeMachine                   (onEnter polymorphism)
 *  Deck, ComboTracker, Combat, DungeonMap, Run, RunStats (+ EventBus = Observer)
 * ===================================================================== */

class Random {
  #s;
  constructor(seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0) { this.#s = seed >>> 0; }
  get state() { return this.#s; }
  set state(v) { this.#s = v; }
  next() { let t = (this.#s += 0x6D2B79F5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
}
class EventBus {
  #fns = [];
  on(fn) { this.#fns.push(fn); }
  emit(e) { for (const f of this.#fns) f(e); }
}

/* ---------------- Cards ---------------- */
class Card {
  constructor(name, cost, type, target, text) {
    if (new.target === Card) throw new TypeError('Card is abstract');
    this.name = name; this.cost = cost; this.type = type; this.target = target; this.text = text;
    this.hack = null; this.wild = false; this.evolved = false; this.rare = false;          // ช่องใส่แฮ็ก 1 ช่องต่อใบ
  }
  get needsTarget() { return this.target === 'enemy'; }
  play(ctx) { throw new Error('play() must be implemented'); } // ctx = {player, combat, target, mult}
}
class AttackCard extends Card {
  constructor(name, cost, dmg, { pierce = false, all = false } = {}) {
    super(name, cost, 'attack', all ? 'all' : 'enemy',
      `ดาเมจ ${dmg}${all ? ' ทุกตัว' : ''}${pierce ? ' (ทะลุเกราะ)' : ''}`);
    this.dmg = dmg; this.pierce = pierce; this.all = all;
  }
  damageFor(enemy) { return this.dmg; }                // hook ให้คลาสลูก override
  play({ player, combat, target, mult }) {
    const targets = this.all ? combat.livingEnemies : [target];
    for (const t of targets) combat.dealDamage(player, t, Math.round(this.damageFor(t) * mult), { pierce: this.pierce });
  }
}
class ExecuteCard extends AttackCard {                 // ศัตรูเลือดต่ำกว่าครึ่ง = ดาเมจ x2
  constructor(name, cost, dmg) { super(name, cost, dmg); this.text = `ดาเมจ ${dmg} (x2 ถ้าศัตรู HP < 50%)`; }
  damageFor(enemy) { return enemy.hp <= enemy.maxHp / 2 ? this.dmg * 2 : this.dmg; }
}
class RecklessCard extends AttackCard {                // เสีย HP ตัวเองเพื่อดาเมจแรง
  constructor(name, cost, dmg, selfCost) { super(name, cost, dmg); this.selfCost = selfCost; this.text = `ดาเมจ ${dmg} แต่เสีย HP ${selfCost}`; }
  play(ctx) { ctx.player.loseHp(this.selfCost); ctx.combat.emit({ type: 'selfHit', amount: this.selfCost }); super.play(ctx); }
}
class BlockCard extends Card {
  constructor(name, cost, v) { super(name, cost, 'block', 'self', `ได้เกราะ ${v}`); this.v = v; }
  play({ player, combat, mult }) { const n = Math.round(this.v * mult); player.gainBlock(n); combat.emit({ type: 'block', target: player, amount: n }); }
}
class HealCard extends Card {
  constructor(name, cost, v) { super(name, cost, 'heal', 'self', `ฟื้น HP ${v}`); this.v = v; }
  play({ player, combat, mult }) { const g = player.restoreHp(Math.round(this.v * mult)); combat.emit({ type: 'heal', target: player, amount: g }); }
}
class DrawCard extends Card {
  constructor(name, cost, n) { super(name, cost, 'utility', 'self', `จั่วการ์ด ${n} ใบ`); this.n = n; }
  play({ player, combat, mult }) { const d = player.deck.drawCards(Math.round(this.n * mult)); combat.emit({ type: 'draw', amount: d }); }
}
class ManaCard extends Card {
  constructor(name, cost, n) { super(name, cost, 'utility', 'self', `ได้พลังงาน ${n}`); this.n = n; }
  play({ player, combat, mult }) { const n = Math.round(this.n * mult); player.mana = Math.min(9, player.mana + n); combat.emit({ type: 'mana', amount: n }); }
}
class LifestealCard extends AttackCard {               // ฟื้น HP ครึ่งหนึ่งของดาเมจที่ทำได้
  constructor(name, cost, dmg) { super(name, cost, dmg); this.text = `ดาเมจ ${dmg} ฟื้น HP ครึ่งหนึ่ง`; }
  play({ player, combat, target, mult }) {
    const dealt = combat.dealDamage(player, target, Math.round(this.damageFor(target) * mult)), g = player.restoreHp(Math.floor(dealt / 2));
    if (g) combat.emit({ type: 'heal', target: player, amount: g });
  }
}
class MultiHitCard extends AttackCard {                // ตีหลายครั้งใส่เป้าที่ยังรอด
  constructor(name, cost, dmg, hits) { super(name, cost, dmg); this.hits = hits; this.text = `ดาเมจ ${dmg} x ${hits} ครั้ง`; }
  play({ player, combat, target, mult }) {
    for (let i = 0; i < this.hits; i++) {
      const t = target.alive ? target : combat.livingEnemies[0];
      if (!t) return;
      combat.dealDamage(player, t, Math.round(this.damageFor(t) * mult));
    }
  }
}
class HybridCard extends AttackCard {                  // โจมตีและได้เกราะ
  constructor(name, cost, dmg, guard) { super(name, cost, dmg); this.guard = guard; this.text = `ดาเมจ ${dmg} และเกราะ ${guard}`; }
  play(ctx) { super.play(ctx); const n = Math.round(this.guard * ctx.mult); ctx.player.gainBlock(n); ctx.combat.emit({ type: 'block', target: ctx.player, amount: n }); }
}
class RecursionCard extends AttackCard {               // แรงขึ้นตามจำนวนข้อคอมโบ
  constructor(name, cost, dmg, per) { super(name, cost, dmg); this.per = per; this.text = `ดาเมจ ${dmg} (+${per} ต่อข้อคอมโบ)`; }
  play(ctx) { const base = this.dmg + this.per * ctx.player.combo.level; ctx.combat.dealDamage(ctx.player, ctx.target, Math.round(base * ctx.mult)); }
}
class StatusCard extends Card {                        // weak: ตีเบาลง 40% / vuln: โดนแรงขึ้น 50%
  constructor(name, cost, status, turns, all = false) {
    super(name, cost, 'utility', all ? 'all' : 'enemy', `${status === 'weak' ? 'อ่อนแรง' : 'เปราะบาง'} ${turns} เทิร์น`);
    this.status = status; this.turns = turns; this.all = all;
  }
  play({ combat, target }) { for (const t of this.all ? combat.livingEnemies : [target]) { t[this.status] += this.turns; combat.emit({ type: 'status', target: t, status: this.status, amount: this.turns }); } }
}
class WildCard extends Card {                          // เติมช่องว่างในคอมโบ: ไม่เสียพลังงาน ไม่เพิ่มตัวคูณ
  constructor(name) { super(name, 0, 'wild', 'self', 'แทนค่าถัดไปในคอมโบ'); this.wild = true; }
  play() {}
}
class BuffCard extends Card {
  constructor(name, cost, pct) { super(name, cost, 'utility', 'self', `ดาเมจ +${pct}% ทั้งการต่อสู้`); this.pct = pct; }
  play({ combat, mult }) { const n = Math.round(this.pct * mult); combat.buff += n / 100; combat.emit({ type: 'buff', amount: n }); }
}
class CompanionCard extends Card {                     // เรียกเพื่อนมาช่วยจนจบการต่อสู้
  constructor(name, cost, makeCompanion, text) { super(name, cost, 'friend', 'self', text); this.makeCompanion = makeCompanion; }
  play({ combat }) { const c = this.makeCompanion(); combat.companions.push(c); combat.emit({ type: 'companion', companion: c }); }
}
/* เพื่อนร่วมทีม: ทำงานเมื่อเล่นการ์ดสีที่กำหนด */
class Companion {
  constructor(name, trigger) { if (new.target === Companion) throw new TypeError('Companion is abstract'); this.name = name; this.trigger = trigger; }
  onCard(card, combat) { if (card.type === this.trigger) this.act(combat); }
  act(combat) { throw new Error('act() must be implemented'); }
}
class CoderFriend extends Companion {
  constructor() { super('เพื่อนสายโค้ด', 'attack'); }
  act(c) { const t = c.livingEnemies[0]; if (t) c.dealDamage(c.player, t, 3); }
}
class AssistantFriend extends Companion {
  constructor() { super('พี่ TA', 'block'); }
  act(c) { c.player.gainBlock(3); c.emit({ type: 'block', target: c.player, amount: 3 }); }
}
class BaristaFriend extends Companion {
  constructor() { super('บาริสต้า', 'utility'); }
  act(c) { c.player.mana = Math.min(9, c.player.mana + 1); c.emit({ type: 'mana', amount: 1 }); }
}
/* แฮ็ก: ใส่ในช่องของการ์ดเพื่อเพิ่มความสามารถ */
class Hack {
  constructor(key, name, text) { if (new.target === Hack) throw new TypeError('Hack is abstract'); this.key = key; this.name = name; this.text = text; }
  supports(card) { return true; }
  scale() { return 1; }
  afterPlay(ctx) {}
}
class PowerHack extends Hack {
  constructor() { super('power', 'แฮ็กพลัง', 'เพิ่มผลที่คูณได้ 50%'); }
  supports(card) {
    return card instanceof AttackCard || card instanceof BlockCard || card instanceof HealCard
      || card instanceof DrawCard || card instanceof ManaCard || card instanceof BuffCard;
  }
  scale() { return 1.5; }
}
class GuardHack extends Hack { constructor() { super('guard', 'แฮ็กเกราะ', 'ได้เกราะ 4 เมื่อเล่น'); } afterPlay({ player, combat }) { player.gainBlock(4); combat.emit({ type: 'block', target: player, amount: 4 }); } }
class DrawHack extends Hack { constructor() { super('draw', 'แฮ็กจั่ว', 'จั่ว 1 ใบเมื่อเล่น'); } afterPlay({ player, combat }) { combat.emit({ type: 'draw', amount: player.deck.drawCards(1) }); } }
class ManaHack extends Hack { constructor() { super('mana', 'แฮ็กพลังงาน', 'ได้พลังงาน 1 เมื่อเล่น'); } afterPlay({ player, combat }) { player.mana = Math.min(9, player.mana + 1); combat.emit({ type: 'mana', amount: 1 }); } }
const HACK_TYPES = { power: PowerHack, guard: GuardHack, draw: DrawHack, mana: ManaHack };
const makeHack = key => key ? new HACK_TYPES[key]() : null;

const CARD_DEFS = {
  slash:    () => new AttackCard('พิมพ์โค้ด', 1, 6),
  heavy:    () => new AttackCard('ดีบัก', 2, 11),
  cleave:   () => new AttackCard('รีแฟกเตอร์', 2, 5, { all: true }),
  pierce:   () => new AttackCard('เบรกพอยต์', 3, 15, { pierce: true }),
  whirl:    () => new AttackCard('ฟอร์ซพุช', 4, 10, { all: true }),
  execute:  () => new ExecuteCard('คิลโปรเซส', 3, 12),
  reckless: () => new RecklessCard('โต้รุ่ง', 1, 12, 3),
  guard:    () => new BlockCard('จดเลกเชอร์', 1, 6),
  bulwark:  () => new BlockCard('ยูนิตเทสต์', 2, 13),
  bandage:  () => new HealCard('ขนมรองท้อง', 1, 5),
  potion:   () => new HealCard('งีบหลับ', 2, 12),
  insight:  () => new DrawCard('อ่านชีท', 1, 2),
  focus:    () => new DrawCard('ตั้งสมาธิ', 0, 1),
  surge:    () => new ManaCard('กาแฟเข้ม', 2, 2),
  wild:     () => new WildCard('การ์ดว่าง'),
  cram:     () => new BuffCard('ติวเข้ม', 1, 25),
  coder:    () => new CompanionCard('เพื่อนสายโค้ด', 1, () => new CoderFriend(), 'โจมตีเพิ่ม 3 ทุกครั้งที่เล่นการ์ดแดง'),
  barista:  () => new CompanionCard('บาริสต้า', 2, () => new BaristaFriend(), 'ได้พลังงาน 1 ทุกครั้งที่เล่นการ์ดม่วง'),
  ping:     () => new AttackCard('ปิง', 0, 3),
  save:     () => new BlockCard('เซฟงาน', 0, 3),
  leech:    () => new LifestealCard('ลอกการบ้าน', 1, 6),
  loop:     () => new MultiHitCard('วนลูป', 1, 2, 4),
  pair:     () => new HybridCard('แพร์โค้ด', 2, 8, 8),
  stall:    () => new StatusCard('ดองงาน', 1, 'weak', 2),
  exploit:  () => new StatusCard('หาช่องโหว่', 1, 'vuln', 2),
  blackout: () => new StatusCard('ไฟดับ', 2, 'weak', 2, true),
  recurse:  () => new RecursionCard('รีเคอร์ชัน', 3, 14, 5),
  firewall: () => new BlockCard('ไฟร์วอลล์', 3, 22),
  feast:    () => new HealCard('บุฟเฟต์', 3, 20),
  deploy:   () => new AttackCard('ดีพลอย', 4, 34),
  thesis:   () => new AttackCard('ธีสิส', 5, 30, { all: true }),
  helper:   () => new CompanionCard('พี่ TA', 1, () => new AssistantFriend(), 'เกราะ +3 ทุกครั้งที่เล่นการ์ดฟ้า'),
};
/* การ์ดวิวัฒนาการ: ได้จากสูตรอัปเกรดในล็อกเกอร์ */
const EVOLVED_DEFS = {
  autocomplete: () => new AttackCard('ออโต้โค้ด', 3, 26),
  rubberduck:   () => new AttackCard('เป็ดดีบัก', 4, 38, { pierce: true }),
  microservice: () => new AttackCard('ไมโครแอป', 4, 22, { all: true }),
  rootaccess:   () => new ExecuteCard('รูทแอ็กเซส', 5, 46),
  infinite:     () => new MultiHitCard('ลูปอนันต์', 4, 6, 6),
  cloudnotes:   () => new BlockCard('โน้ตคลาวด์', 3, 26),
  pipeline:     () => new BlockCard('ไปป์ไลน์', 4, 40),
  zerotrust:    () => new HybridCard('ซีโร่ทรัสต์', 5, 30, 30),
};
const RECIPES = [
  { base: 'slash', item: 'focus', result: 'autocomplete' }, { base: 'heavy', item: 'insight', result: 'rubberduck' },
  { base: 'cleave', item: 'surge', result: 'microservice' }, { base: 'execute', item: 'reckless', result: 'rootaccess' },
  { base: 'loop', item: 'ping', result: 'infinite' }, { base: 'guard', item: 'bandage', result: 'cloudnotes' },
  { base: 'bulwark', item: 'potion', result: 'pipeline' }, { base: 'firewall', item: 'save', result: 'zerotrust' },
];
class CardLibrary {
  static make(key) { const c = (CARD_DEFS[key] ?? EVOLVED_DEFS[key])(); c.key = key; c.evolved = key in EVOLVED_DEFS; c.rare = key in CardLibrary.WEIGHTS; return c; }   // key ใช้ตอนบันทึกเกม
  static starterDeck() { return ['slash', 'slash', 'slash', 'guard', 'guard', 'focus'].map(CardLibrary.make); }
  static WEIGHTS = { wild: 0.3 };                         // การ์ดหายาก (ใบอื่นน้ำหนัก 1)
  /** การ์ด cost 0–1 ใช้ได้ตั้งแต่เลเวล 1 จากนั้น cost 2, 3, 4, 5 ปลดล็อกที่เลเวล 3, 5, 7, 9 */
  static unlockLevel(cost) { return cost < 2 ? 1 : 2 * cost - 1; }
  static rewardChoices(rng, n = 3, level = Infinity) {
    const pool = Object.keys(CARD_DEFS).filter(k => CardLibrary.unlockLevel(CARD_DEFS[k]().cost) <= level), w = k => CardLibrary.WEIGHTS[k] ?? 1, out = [];
    while (out.length < n && pool.length) {
      let r = rng.next() * pool.reduce((s, k) => s + w(k), 0), i = 0;
      while (i < pool.length - 1 && (r -= w(pool[i])) >= 0) i++;
      out.push(CardLibrary.make(pool.splice(i, 1)[0]));
    }
    return out;
  }
}

/* ---------------- Deck (encapsulated piles) ---------------- */
class Deck {
  #draw; #hand = []; #discard = []; #rng;
  constructor(cards, rng) { this.#rng = rng; this.#draw = rng.shuffle([...cards]); }
  get hand() { return [...this.#hand]; }
  get drawCount() { return this.#draw.length; }
  get discardCount() { return this.#discard.length; }
  get size() { return this.#draw.length + this.#hand.length + this.#discard.length; }
  drawCards(n) {
    let got = 0;
    while (got < n && this.#hand.length < 10) {
      if (!this.#draw.length) { if (!this.#discard.length) break; this.#draw = this.#rng.shuffle(this.#discard); this.#discard = []; }
      this.#hand.push(this.#draw.pop()); got++;
    }
    return got;
  }
  playAt(i) { const [c] = this.#hand.splice(i, 1); this.#discard.push(c); return c; }
  discardHand() { this.#discard.push(...this.#hand); this.#hand = []; }
  addCard(card) { this.#discard.push(card); }
  get cards() { return [...this.#draw, ...this.#hand, ...this.#discard]; }
  get summary() {
    const groups = new Map();
    for (const card of this.cards) {
      const key = JSON.stringify([card.key ?? card.name, card.cost, card.hack?.key]);
      const group = groups.get(key);
      if (group) group.count++;
      else groups.set(key, { card, count: 1 });
    }
    return [...groups.values()].sort((a, b) => a.card.cost - b.card.cost || a.card.name.localeCompare(b.card.name, 'th'));
  }
  removeCard(card) {
    for (const pile of [this.#draw, this.#hand, this.#discard]) { const i = pile.indexOf(card); if (i >= 0) { pile.splice(i, 1); return true; } }
    return false;
  }
  toJSON() { const keys = a => a.map(c => c.hack ? c.key + '+' + c.hack.key : c.key); return { draw: keys(this.#draw), hand: keys(this.#hand), discard: keys(this.#discard) }; }
  static fromJSON(data, rng) {
    const d = new Deck([], rng), cards = a => a.map(s => { const [k, g] = s.split('+'), c = CardLibrary.make(k); c.hack = makeHack(g); return c; });
    d.#draw = cards(data.draw); d.#hand = cards(data.hand); d.#discard = cards(data.discard);
    return d;
  }
}

/* ---------------- Combo ---------------- */
class ComboTracker {
  #last = null; #level = 0; #chain = [];
  reset() { this.#last = null; this.#level = 0; this.#chain = []; }
  get chain() { return [...this.#chain]; }
  get level() { return this.#level; }
  get multiplier() { return 1 + this.#level; }            // x1 → x2 → x3 ตามความยาวคอมโบ
  get nextCost() { return this.#last === null ? null : this.#last + 1; }
  /** เล่นการ์ดค่า cost ต่อกันแบบ +1 พอดี = คอมโบ */
  register(cost, wild = false) {
    if (wild) { this.#last = this.#last === null ? 0 : this.#last + 1; this.#chain.push('W'); return false; }
    const hit = this.#last !== null && cost === this.#last + 1;
    this.#level = hit ? this.#level + 1 : 0;
    this.#chain = hit ? [...this.#chain, cost] : [cost];
    this.#last = cost;
    return hit;
  }
}

/* ---------------- Combatants ---------------- */
class Combatant {
  #hp;
  constructor(name, icon, maxHp) {
    if (new.target === Combatant) throw new TypeError('Combatant is abstract');
    this.name = name; this.icon = icon; this.maxHp = maxHp; this.#hp = maxHp; this.block = 0; this.weak = 0; this.vuln = 0;
  }
  get hp() { return this.#hp; }
  get alive() { return this.#hp > 0; }
  gainBlock(n) { this.block += n; }
  takeDamage(amount, { pierce = false } = {}) {
    let a = Math.max(0, amount), absorbed = 0;
    if (!pierce) { absorbed = Math.min(this.block, a); this.block -= absorbed; a -= absorbed; }
    const dealt = Math.min(a, this.#hp); this.#hp -= dealt;
    return { dealt, absorbed };
  }
  setHp(n) { this.#hp = Math.max(0, Math.min(this.maxHp, n)); }   // ใช้ตอนโหลดเกม
  loseHp(n) { this.#hp = Math.max(1, this.#hp - n); }       // ไม่ฆ่าตัวตายเอง
  restoreHp(n) { const g = Math.max(0, Math.min(n, this.maxHp - this.#hp)); this.#hp += g; return g; }
}
/* ---------------- Roles: สำรับเริ่มต้นและความสามารถประจำตัวต่างกัน ---------------- */
class Role {
  constructor(key, name, text, maxHp, starter) { if (new.target === Role) throw new TypeError('Role is abstract'); Object.assign(this, { key, name, text, maxHp, starter }); }
  get victoryHeal() { return 0; }
  makeDeck() { return this.starter.map(CardLibrary.make); }
  setup(player) {}                                        // ตอนสร้างตัวละคร
  onCombatStart(combat) {}                                // ทุกครั้งที่เริ่มสู้
}
class DeveloperRole extends Role {
  constructor() { super('dev', 'สายโค้ด', 'สมดุล HP +2 หลังชนะทุกครั้ง', 70, ['slash', 'slash', 'slash', 'guard', 'guard', 'focus']); }
  get victoryHeal() { return 2; }
}
class SecurityRole extends Role {
  constructor() { super('sec', 'สายซีเคียวริตี้', 'เริ่มสู้พร้อมเกราะ 5', 78, ['slash', 'slash', 'guard', 'guard', 'save', 'exploit']); }
  onCombatStart(c) { c.player.gainBlock(5); c.emit({ type: 'block', target: c.player, amount: 5 }); }
}
class LeaderRole extends Role {
  constructor() { super('lead', 'หัวหน้ากลุ่ม', 'เหรียญ +25% มีเพื่อนในสำรับ', 74, ['slash', 'slash', 'guard', 'guard', 'coder', 'helper', 'ping']); }
  setup(p) { p.goldMult += 0.25; }
}
class NightOwlRole extends Role {
  constructor() { super('owl', 'สายโต้รุ่ง', 'ดาเมจ +25% แต่ HP น้อย', 62, ['slash', 'reckless', 'reckless', 'leech', 'guard', 'guard', 'ping']); }
  setup(p) { p.power += 0.25; }
}
class ResearcherRole extends Role {
  constructor() { super('res', 'สายวิจัย', 'เทิร์นแรกจั่วเพิ่ม 2 ใบ', 66, ['slash', 'slash', 'loop', 'guard', 'guard', 'stall', 'insight', 'focus']); }
  onCombatStart(c) { c.emit({ type: 'draw', amount: c.player.deck.drawCards(2) }); }
}
const ROLES = [new DeveloperRole(), new SecurityRole(), new LeaderRole(), new NightOwlRole(), new ResearcherRole()];
const roleOf = key => ROLES.find(r => r.key === key) ?? ROLES[0];

class Player extends Combatant {
  constructor(rng, role = ROLES[0]) {
    super('นักศึกษา', '🧑‍🎓', role.maxHp); this.role = role;
    this.mana = 3; this.combo = new ComboTracker();
    this.deck = new Deck(role.makeDeck(), rng);
    this.level = 1; this.xp = 0; this.pendingPicks = 0; this.power = 1; this.goldMult = 1; this.coins = 0; role.setup(this);
  }
  get maxMana() { return Math.min(7, 3 + Math.floor((this.level - 1) / 2)); }   // +1 ที่เลเวล 3, 5, 7, 9
  get xpToNext() { return 20 + 15 * this.level; }
  /** คืนจำนวนเลเวลที่เพิ่มขึ้น */
  gainXp(n) {
    this.xp += n; let ups = 0;
    while (this.xp >= this.xpToNext) { this.xp -= this.xpToNext; this.level++; ups++; }
    this.pendingPicks += ups;                              // เลเวลละ 1 การ์ด
    return ups;
  }
  toJSON() { return { role: this.role.key, power: this.power, goldMult: this.goldMult, coins: this.coins, name: this.name, hp: this.hp, maxHp: this.maxHp, level: this.level, xp: this.xp, deck: this.deck.toJSON() }; }
  static fromJSON(data, rng) {
    const p = new Player(rng, roleOf(data.role));
    p.name = data.name; p.maxHp = data.maxHp; p.setHp(data.hp); p.level = data.level; p.xp = data.xp; p.power = data.power; p.goldMult = data.goldMult; p.coins = data.coins; p.deck = Deck.fromJSON(data.deck, rng);
    return p;
  }
  startTurn() { this.block = 0; this.mana = this.maxMana; this.combo.reset(); this.deck.drawCards(5); }
}

class Intent {
  constructor(icon, label, value) { if (new.target === Intent) throw new TypeError('Intent is abstract'); this.icon = icon; this.label = label; this.value = value; }
  scale(f) { this.value = Math.round(this.value * f); this.label = this.label.replace(/\d+/, this.value); return this; }
  execute(enemy, combat) { throw new Error('execute() must be implemented'); }
}
class AttackIntent extends Intent {
  constructor(v) { super('⚔️', `โจมตี ${v}`, v); }
  execute(e, c) { c.dealDamage(e, c.player, this.value); }
}
class BlockIntent extends Intent {
  constructor(v) { super('🛡️', `ตั้งรับ ${v}`, v); }
  execute(e, c) { e.gainBlock(this.value); c.emit({ type: 'block', target: e, amount: this.value }); }
}
class DrainIntent extends Intent {
  constructor(v) { super('🩸', `ดูดพลังชีวิต ${v}`, v); }
  execute(e, c) { const dealt = c.dealDamage(e, c.player, this.value); const g = e.restoreHp(dealt); if (g) c.emit({ type: 'heal', target: e, amount: g }); }
}

class Enemy extends Combatant {
  constructor(name, icon, hp) { super(name, icon, hp); if (new.target === Enemy) throw new TypeError('Enemy is abstract'); this.intent = null; this.might = 1; }
  static HP_STEP = 0.14; static MIGHT_STEP = 0.08;
  /** ศัตรูชั้นสูงแข็งแรงขึ้น */
  atFloor(floor) { this.maxHp = Math.round(this.maxHp * (1 + Enemy.HP_STEP * (floor - 1))); this.setHp(this.maxHp); this.might = 1 + Enemy.MIGHT_STEP * (floor - 1); return this; }
  chooseIntent(turn, rng) { throw new Error('chooseIntent() must be implemented'); }
  act(combat) { this.block = 0; this.intent.execute(this, combat); }
}
class SyntaxBug extends Enemy {
  constructor() { super('บั๊กซินแทกซ์', '🐞', 17); }
  chooseIntent(t, rng) { this.intent = new AttackIntent(rng.pick([6, 8, 10])); }
}
class GhostTeammate extends Enemy {
  constructor() { super('เพื่อนกลุ่มผี', '👻', 40); }
  chooseIntent(t) { this.intent = [new AttackIntent(10), new BlockIntent(8), new AttackIntent(14)][(t - 1) % 3]; }
}
class DeadlineDemon extends Enemy {
  constructor() { super('ปีศาจเดดไลน์', '⏰', 46); }
  chooseIntent(t, rng) { this.intent = rng.pick([new DrainIntent(9), new AttackIntent(11), new BlockIntent(6)]); }
}
class FinalExam extends Enemy {                       // บอส
  constructor() { super('ข้อสอบไฟนอล', '📝', 190); }
  chooseIntent(t) { this.intent = [new AttackIntent(15), new BlockIntent(14), new AttackIntent(26), new DrainIntent(11)][(t - 1) % 4]; }
}

/* ---------------- Combat ---------------- */
class Combat {
  constructor(player, enemies, rng, bus) {
    this.player = player; this.enemies = enemies; this.rng = rng; this.bus = bus;
    this.turn = 1; this.result = null; this.companions = []; this.buff = 0;
  }
  emit(e) { this.bus.emit(e); }
  get livingEnemies() { return this.enemies.filter(e => e.alive); }
  get isOver() { return this.result !== null; }
  start() { this.emit({ type: 'combatStart', combat: this }); this.#beginTurn(); this.player.role.onCombatStart(this); }
  #beginTurn() {
    this.player.startTurn();
    for (const e of this.livingEnemies) { e.chooseIntent(this.turn, this.rng); e.intent.scale(e.might); }
    this.emit({ type: 'turn', turn: this.turn });
  }
  dealDamage(source, target, amount, { pierce = false } = {}) {
    if (source.weak > 0) amount = Math.round(amount * 0.6);
    if (target.vuln > 0) amount = Math.round(amount * 1.5);
    const { dealt, absorbed } = target.takeDamage(amount, { pierce });
    this.emit({ type: 'damage', source, target, amount: dealt, absorbed });
    if (!target.alive) {
      this.emit({ type: 'death', target });
      if (target !== this.player) {                       // ได้ XP เท่า HP สูงสุดของศัตรู
        const ups = this.player.gainXp(target.maxHp);
        this.emit({ type: 'xp', amount: target.maxHp });
        if (ups) this.emit({ type: 'levelUp', amount: this.player.level });
      }
    }
    return dealt;
  }
  /** ตัวคูณรวมของการ์ดเมื่อคอมโบอยู่ที่ comboMult */
  multFor(card, comboMult) { return comboMult * (card.hack ? card.hack.scale() : 1) * (card.type === 'attack' ? this.player.power + this.buff : 1); }
  playCard(index, target = null) {
    if (this.isOver) throw new Error('การต่อสู้จบแล้ว');
    const p = this.player, card = p.deck.hand[index];
    if (!card) throw new Error('ไม่มีการ์ดใบนี้');
    if (card.cost > p.mana) throw new Error('พลังงานไม่พอ');
    let t = null;
    if (card.needsTarget) { t = target && target.alive && this.enemies.includes(target) ? target : this.livingEnemies[0]; }
    p.mana -= card.cost;
    const hit = p.combo.register(card.cost, card.wild);
    p.deck.playAt(index);
    this.emit({ type: 'play', card, combo: p.combo.level, hit, mult: p.combo.multiplier });
    const ctx = { player: p, combat: this, target: t, mult: this.multFor(card, p.combo.multiplier) };
    card.play(ctx);
    if (card.hack) card.hack.afterPlay(ctx);
    for (const c of this.companions) c.onCard(card, this);
    this.#check();
  }
  endTurn() {
    if (this.isOver) return;
    this.player.deck.discardHand();
    for (const e of this.livingEnemies) {
      this.emit({ type: 'enemyAct', enemy: e });
      e.act(this);
      e.weak = Math.max(0, e.weak - 1); e.vuln = Math.max(0, e.vuln - 1);
      if (this.#check()) return;
    }
    this.turn++; this.#beginTurn();
  }
  #check() {
    if (this.result) return true;
    if (!this.player.alive) this.result = 'lost';
    else if (!this.livingEnemies.length) this.result = 'won';
    if (this.result) this.player.deck.discardHand();      // ไม่ให้การ์ดค้างไปการต่อสู้ถัดไป
    if (this.result) this.emit({ type: 'combatEnd', result: this.result });
    return this.isOver;
  }
}

/* ---------------- Map & entities ---------------- */
class MapEntity {
  constructor(icon) { if (new.target === MapEntity) throw new TypeError('MapEntity is abstract'); this.icon = icon; }
  onEnter(run) { throw new Error('onEnter() must be implemented'); }
}
class EnemyGroup extends MapEntity {
  constructor(enemies) { super(enemies[0].icon); this.enemies = enemies; }
  onEnter(run) { run.startCombat(this); }
  static random(rng, floor) {
    const { pool } = LEVELS[floor - 1], n = rng.chance(0.4 + floor * 0.1) ? 2 : 1;
    return new EnemyGroup(Array.from({ length: n }, () => new (rng.pick(pool))().atFloor(floor)));
  }
}
class Locker extends MapEntity { constructor() { super('🗄️'); } onEnter(run) { run.openLocker(); } }
class CoffeeMachine extends MapEntity {
  constructor() { super('☕'); }
  onEnter(run) { const g = run.player.restoreHp(20); run.emit({ type: 'heal', target: run.player, amount: g, source: 'coffee' }); run.removeEntity(); }
}

/* ชื่อชนิดสำหรับบันทึก/โหลด (ไม่ใช้ constructor.name เพราะถูกย่อชื่อตอน build) */
const ENEMY_TYPES = { SyntaxBug, GhostTeammate, DeadlineDemon, FinalExam };
const PROP_TYPES = { Locker, CoffeeMachine };
const typeName = (types, obj) => Object.keys(types).find(k => obj.constructor === types[k]);

class DungeonMap {
  static DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];     // N E S W
  constructor(w, h) {
    this.w = w; this.h = h; this.grid = Array.from({ length: h }, () => Array(w).fill(1));
    this.entities = new Map(); this.seen = new Set(); this.start = { x: 1, y: 1 }; this.exit = null;
  }
  isWall(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h || this.grid[y][x] === 1; }
  key(x, y) { return x + ',' + y; }
  entityAt(x, y) { return this.entities.get(this.key(x, y)) || null; }
  place(x, y, ent) { this.entities.set(this.key(x, y), ent); }
  remove(x, y) { this.entities.delete(this.key(x, y)); }
  markSeen(x, y) { if (!this.isWall(x, y) || true) this.seen.add(this.key(x, y)); }
  floors() { const r = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.isWall(x, y)) r.push({ x, y }); return r; }

  toJSON() {
    return { floor: this.floor, layout: this.layout, w: this.w, h: this.h, grid: this.grid, exit: this.exit, seen: [...this.seen],
      entities: [...this.entities].map(([at, e]) => e instanceof EnemyGroup ? { at, enemies: e.enemies.map(x => typeName(ENEMY_TYPES, x)) } : { at, prop: typeName(PROP_TYPES, e) }) };
  }
  static fromJSON(data) {
    const m = new DungeonMap(data.w, data.h);
    m.floor = data.floor; m.layout = data.layout; m.grid = data.grid.map(r => [...r]); m.exit = { ...data.exit }; m.seen = new Set(data.seen);
    for (const e of data.entities) m.entities.set(e.at, e.enemies ? new EnemyGroup(e.enemies.map(t => new ENEMY_TYPES[t]().atFloor(data.floor))) : new PROP_TYPES[e.prop]());
    return m;
  }

  /** ระยะจากจุดเริ่ม (BFS) ของทุกช่องที่เดินถึง */
  distances(from = this.start) {
    const dist = new Map([[this.key(from.x, from.y), 0]]), q = [[from.x, from.y]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of DungeonMap.DIRS) {
        const k = this.key(x + dx, y + dy);
        if (!this.isWall(x + dx, y + dy) && !dist.has(k)) { dist.set(k, dist.get(this.key(x, y)) + 1); q.push([x + dx, y + dy]); }
      }
    }
    return dist;
  }
  openSides(x, y) { return DungeonMap.DIRS.filter(([dx, dy]) => !this.isWall(x + dx, y + dy)).length; }

  static generate(rng, floor) {
    const level = LEVELS[floor - 1], gen = new (rng.pick(level.generators))();
    const m = new DungeonMap(gen.size, gen.size); m.floor = floor; m.layout = gen.key;
    gen.carve(m, rng);
    const dist = m.distances(), spots = [...dist].map(([k, d]) => { const [x, y] = k.split(',').map(Number); return { x, y, d }; });
    const far = spots.reduce((a, b) => (b.d > a.d ? b : a)); m.exit = { x: far.x, y: far.y };
    if (floor === LEVELS.length) m.place(far.x, far.y, new EnemyGroup([new FinalExam().atFloor(floor)]));
    const free = rng.shuffle(spots.filter(p => p.d > 2 && p !== far));
    for (let i = 0; i < level.lockers && free.length; i++) {      // ล็อกเกอร์ชอบอยู่ทางตัน
      const j = free.findIndex(p => m.openSides(p.x, p.y) === 1), [p] = free.splice(Math.max(0, j), 1); m.place(p.x, p.y, new Locker());
    }
    for (let i = 0; i < level.enemies && free.length; i++) { const p = free.pop(); m.place(p.x, p.y, EnemyGroup.random(rng, floor)); }
    if (free.length) { const p = free.pop(); m.place(p.x, p.y, new CoffeeMachine()); }
    return m;
  }
}

/* ---------------- Map generators (Strategy) ---------------- */
class MapGenerator {
  constructor(key, size) { if (new.target === MapGenerator) throw new TypeError('MapGenerator is abstract'); this.key = key; this.size = size; }
  carve(map, rng) { throw new Error('carve() must be implemented'); }
  fill(map, x0, y0, w, h) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) map.grid[y][x] = 0; }
}
class MazeGenerator extends MapGenerator {               // เขาวงกตพร้อมทางวน
  constructor() { super('maze', 11); }
  carve(m, rng) {
    const n = this.size, stack = [[1, 1]]; m.grid[1][1] = 0;
    while (stack.length) {
      const [cx, cy] = stack[stack.length - 1];
      const opts = DungeonMap.DIRS.map(([dx, dy]) => [cx + dx * 2, cy + dy * 2, dx, dy]).filter(([x, y]) => x > 0 && y > 0 && x < n - 1 && y < n - 1 && m.grid[y][x] === 1);
      if (!opts.length) { stack.pop(); continue; }
      const [x, y, dx, dy] = rng.pick(opts); m.grid[cy + dy][cx + dx] = 0; m.grid[y][x] = 0; stack.push([x, y]);
    }
    for (let i = 0; i < 7; i++) { const x = rng.int(1, n - 2), y = rng.int(1, n - 2); if ((x % 2 === 1) !== (y % 2 === 1)) m.grid[y][x] = 0; }
  }
}
class RoomsGenerator extends MapGenerator {              // ห้องสี่เหลี่ยมเชื่อมด้วยทางเดิน
  constructor() { super('rooms', 15); }
  carve(m, rng) {
    const rooms = [];
    for (let i = 0; i < 80 && rooms.length < 7; i++) {
      const w = rng.int(2, 4), h = rng.int(2, 4), x = rng.int(1, this.size - 1 - w), y = rng.int(1, this.size - 1 - h);
      if (rooms.some(r => x <= r.x + r.w && x + w >= r.x && y <= r.y + r.h && y + h >= r.y)) continue;
      this.fill(m, x, y, w, h); rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
    }
    const link = (a, b) => {                              // ทางเดินรูปตัว L
      const [vx, hy] = rng.chance(0.5) ? [b.cx, a.cy] : [a.cx, b.cy];
      for (let x = Math.min(a.cx, b.cx); x <= Math.max(a.cx, b.cx); x++) m.grid[hy][x] = 0;
      for (let y = Math.min(a.cy, b.cy); y <= Math.max(a.cy, b.cy); y++) m.grid[y][vx] = 0;
    };
    for (let i = 1; i < rooms.length; i++) link(rooms[i - 1], rooms[i]);
    if (rooms.length > 3) link(rooms[0], rooms[rooms.length - 1]);
    m.start = { x: rooms[0].cx, y: rooms[0].cy };
  }
}
class HallGenerator extends MapGenerator {               // โถงใหญ่มีเสา
  constructor() { super('hall', 11); }
  carve(m, rng) {
    this.fill(m, 1, 1, this.size - 2, this.size - 2);
    for (let y = 2; y < this.size - 1; y += 2) for (let x = 2; x < this.size - 1; x += 2) if (rng.chance(0.75)) m.grid[y][x] = 1;
  }
}
class RingGenerator extends MapGenerator {               // ทางเดินวงแหวนรอบลานกลาง มีห้องย่อย
  constructor() { super('ring', 13); }
  carve(m, rng) {
    const n = this.size, c = n >> 1;
    for (let i = 2; i < n - 2; i++) for (const [x, y] of [[i, 2], [i, n - 3], [2, i], [n - 3, i]]) m.grid[y][x] = 0;
    this.fill(m, c - 1, c - 1, 3, 3);
    const spokes = rng.shuffle([[0, -1], [1, 0], [0, 1], [-1, 0]]).slice(0, rng.int(2, 4));
    for (const [dx, dy] of spokes) for (let d = 1; d <= c - 2; d++) m.grid[c + dy * d][c + dx * d] = 0;
    for (let i = 0; i < 10; i++) {                        // ห้องย่อยติดผนังด้านนอก
      const p = 2 + rng.int(0, n - 5), [x, y] = rng.pick([[p, 1], [p, n - 2], [1, p], [n - 2, p]]); m.grid[y][x] = 0;
    }
    m.start = { x: 2, y: 2 };
  }
}
/* ---------------- Levels ---------------- */
const LEVELS = [
  { name: 'ห้องเรียน', generators: [MazeGenerator, RoomsGenerator], enemies: 4, lockers: 2, pool: [SyntaxBug, SyntaxBug, GhostTeammate] },
  { name: 'ห้องสมุด', generators: [RoomsGenerator, RingGenerator], enemies: 4, lockers: 2, pool: [SyntaxBug, GhostTeammate, GhostTeammate] },
  { name: 'โรงอาหาร', generators: [HallGenerator, RoomsGenerator], enemies: 5, lockers: 2, pool: [SyntaxBug, SyntaxBug, GhostTeammate, DeadlineDemon] },
  { name: 'ห้องแล็บคอม', generators: [RingGenerator, MazeGenerator], enemies: 5, lockers: 2, pool: [SyntaxBug, GhostTeammate, DeadlineDemon, DeadlineDemon] },
  { name: 'ห้องสอบ', generators: [MazeGenerator, HallGenerator, RingGenerator], enemies: 4, lockers: 2, pool: [GhostTeammate, DeadlineDemon] },
];

/* ---------------- Profile (อัปเกรดถาวรข้ามรอบ) ---------------- */
class Profile {
  static UPGRADES = { hp: { name: 'ร่างกายแข็งแรง', text: 'HP สูงสุด +5' }, power: { name: 'พิมพ์ไว', text: 'ดาเมจ +5%' }, gold: { name: 'ทุนการศึกษา', text: 'เหรียญ +20%' } };
  static MAX = 5;
  #coins; #levels;
  constructor(data = {}) {
    const n = v => Number.isInteger(v) && v > 0 ? v : 0;
    this.#coins = n(data?.coins); this.#levels = {};
    for (const k of Object.keys(Profile.UPGRADES)) this.#levels[k] = Math.min(Profile.MAX, n(data?.levels?.[k]));
  }
  get coins() { return this.#coins; }
  level(k) { return this.#levels[k]; }
  cost(k) { return 30 * (this.#levels[k] + 1); }
  canBuy(k) { return this.#levels[k] < Profile.MAX && this.#coins >= this.cost(k); }
  buy(k) { if (!this.canBuy(k)) return false; this.#coins -= this.cost(k); this.#levels[k]++; return true; }
  earn(n) { this.#coins += n; }
  refund() { for (const k of Object.keys(this.#levels)) { while (this.#levels[k] > 0) { this.#levels[k]--; this.#coins += this.cost(k); } } }
  applyTo(p) { p.maxHp += 5 * this.level('hp'); p.setHp(p.maxHp); p.power += 0.05 * this.level('power'); p.goldMult += 0.2 * this.level('gold'); }
  toJSON() { return { coins: this.#coins, levels: { ...this.#levels } }; }
}

/* Run statistics follow the same events that drive the UI. */
class RunStats {
  #highestCombo;
  #fightsWon;
  #upgrades;
  #partial;

  constructor(data) {
    const count = value => Number.isSafeInteger(value) && value >= 0 ? value : 0;
    this.#highestCombo = count(data?.highestCombo);
    this.#fightsWon = count(data?.fightsWon);
    this.#upgrades = count(data?.upgrades);
    this.#partial = data?.partial === true;
  }

  get highestCombo() { return this.#highestCombo; }
  get fightsWon() { return this.#fightsWon; }
  get upgrades() { return this.#upgrades; }
  get partial() { return this.#partial; }

  record(event) {
    if (event.type === 'play' && event.hit) this.#highestCombo = Math.max(this.#highestCombo, event.mult);
    else if (event.type === 'combatEnd' && event.result === 'won') this.#fightsWon++;
    else if (event.type === 'evolve') this.#upgrades++;
  }

  toJSON() {
    return {
      highestCombo: this.#highestCombo,
      fightsWon: this.#fightsWon,
      upgrades: this.#upgrades,
      partial: this.#partial,
    };
  }
}

/* ---------------- Run (state machine) ---------------- */
class Run {
  static MAX_FLOOR = LEVELS.length;
  constructor({ rng = new Random(), profile = null, role = ROLES[0] } = {}) {
    this.rng = rng; this.bus = new EventBus(); this.player = new Player(rng, role);
    this.stats = new RunStats();
    this.bus.on(event => this.stats.record(event));
    this.floor = 1; this.dir = 1; this.mode = 'explore'; this.combat = null; this.rewardChoices = []; this.rewardSource = null;
    this.hackChoices = []; this.chosenHack = null; this.gift = null; this.upgradeIndex = null; if (profile) profile.applyTo(this.player);
    this.#loadFloor();
  }
  on(fn) { this.bus.on(fn); } emit(e) { this.bus.emit(e); }
  #loadFloor() {
    this.map = DungeonMap.generate(this.rng, this.floor);
    this.x = this.map.start.x; this.y = this.map.start.y;
    this.dir = [1, 2, 0, 3].find(d => !this.map.isWall(this.x + DungeonMap.DIRS[d][0], this.y + DungeonMap.DIRS[d][1])) ?? 1;   // หันไปทางที่เดินได้
    this.map.markSeen(this.x, this.y);
    this.emit({ type: 'floor', floor: this.floor });
  }
  get canSave() { return this.mode === 'explore'; }       // บันทึกได้เฉพาะตอนเดินสำรวจ
  toJSON() {
    if (!this.canSave) throw new Error('บันทึกได้เฉพาะตอนเดินสำรวจ');
    return { version: 4, rng: this.rng.state, floor: this.floor, x: this.x, y: this.y, dir: this.dir, player: this.player.toJSON(), map: this.map.toJSON(), stats: this.stats.toJSON() };
  }
  static fromJSON(data) {
    if (data?.version !== 4) throw new Error('ไฟล์เซฟไม่ถูกต้อง');
    const rng = new Random(0), run = new Run({ rng });
    run.player = Player.fromJSON(data.player, rng); run.map = DungeonMap.fromJSON(data.map);
    run.floor = data.floor; run.x = data.x; run.y = data.y; run.dir = data.dir;
    run.stats = new RunStats(data.stats ?? { partial: true });
    rng.state = data.rng;                                  // คืนสถานะสุ่มเป็นขั้นสุดท้าย
    return run;
  }
  get facing() { return DungeonMap.DIRS[this.dir]; }
  removeEntity() { this.map.remove(this.x, this.y); }

  turn(delta) { if (this.mode !== 'explore') return; this.dir = (this.dir + (delta > 0 ? 1 : 3)) % 4; }
  move(sign) { // +1 เดินหน้า / -1 ถอยหลัง
    if (this.mode !== 'explore') return false;
    const [dx, dy] = this.facing, nx = this.x + dx * sign, ny = this.y + dy * sign;
    if (this.map.isWall(nx, ny)) { this.emit({ type: 'bump' }); return false; }
    this.x = nx; this.y = ny; this.map.markSeen(nx, ny);
    for (const [ax, ay] of DungeonMap.DIRS) this.map.markSeen(nx + ax, ny + ay);
    const ent = this.map.entityAt(nx, ny);
    if (ent) ent.onEnter(this); else this.#checkExit();
    return true;
  }
  startCombat(group) {
    this.mode = 'combat'; this.group = group;
    this.combat = new Combat(this.player, group.enemies, this.rng, this.bus);
    this.combat.start();
  }
  playCard(i, target) { this.#combatStep(() => this.combat.playCard(i, target)); }
  endTurn() { this.#combatStep(() => this.combat.endTurn()); }
  #combatStep(fn) {
    if (this.mode !== 'combat') throw new Error('ไม่ได้อยู่ในการต่อสู้');
    fn();
    if (this.combat.result === 'lost') this.mode = 'lost';
    else if (this.combat.result === 'won') {
      this.removeEntity();
      const g = this.player.restoreHp(4 + this.player.role.victoryHeal); this.emit({ type: 'heal', target: this.player, amount: g, source: 'victory' });
      const coins = Math.round(this.group.enemies.reduce((s, e) => s + e.maxHp, 0) / 4 * this.player.goldMult);
      this.player.coins += coins; this.emit({ type: 'coins', amount: coins });
      this.#nextPrompt();
    }
  }
  offerReward(source) {
    this.mode = 'reward'; this.rewardSource = source;
    this.rewardChoices = CardLibrary.rewardChoices(this.rng, 3, this.player.level);
    this.emit({ type: 'reward', source });
  }
  pickReward(i) {            // i = null → ข้าม
    if (this.mode !== 'reward') throw new Error('ไม่ได้อยู่ในหน้ารางวัล');
    if (i !== null) this.player.deck.addCard(this.rewardChoices[i]);
    this.rewardChoices = []; this.player.pendingPicks--;
    this.#nextPrompt();
  }
  /* หลังชนะ: เลือกการ์ดตามจำนวนเลเวล แล้วค่อยเดินต่อ */
  #nextPrompt() { if (this.player.pendingPicks > 0) this.offerReward('level'); else this.#resume(); }
  #resume() { this.mode = 'explore'; this.combat = null; this.#checkExit(); }

    /* ล็อกเกอร์: สุ่ม การ์ดฟรี / แฮ็ก / อัปเกรด (เฉพาะเมื่อมีการ์ดครบ) */
  get socketable() {
    return this.player.deck.cards.filter(c => !c.hack && (!this.chosenHack || this.chosenHack.supports(c)));
  }
  get lockerOptions() {
    const o = ['gift'];
    if (this.socketable.length) o.push('hack');
    if (this.evolutions.some(e => e.ready)) o.push('upgrade');
    return o;
  }
  openLocker(kind = this.rng.pick(this.lockerOptions)) {
    if (!this.lockerOptions.includes(kind)) throw new Error('ล็อกเกอร์นี้เปิดแบบนั้นไม่ได้');
    this.removeEntity(); this.mode = kind;
    if (kind === 'gift') this.gift = CardLibrary.rewardChoices(this.rng, 1, this.player.level)[0];
    else if (kind === 'hack') {
      this.chosenHack = null;
      const cards = this.socketable;
      this.hackChoices = this.rng.shuffle(Object.keys(HACK_TYPES)).map(makeHack)
        .filter(hack => cards.some(card => hack.supports(card))).slice(0, 3);
    }
    else this.upgradeIndex = this.rng.pick(this.evolutions.map((e, i) => e.ready ? i : -1).filter(i => i >= 0));
    this.emit({ type: 'locker', source: kind });
  }
  takeGift(take) {
    if (this.mode !== 'gift') throw new Error('ไม่ได้อยู่ในหน้าการ์ดฟรี');
    if (take) this.player.deck.addCard(this.gift);
    this.gift = null; this.#resume();
  }
  takeUpgrade(take) {
    if (this.mode !== 'upgrade') throw new Error('ไม่ได้อยู่ในหน้าอัปเกรด');
    if (take) this.#fuse(this.upgradeIndex);
    this.upgradeIndex = null; this.#resume();
  }
  /* แฮ็ก 2 ขั้น: เลือกแฮ็ก (เปลี่ยนไม่ได้) แล้วค่อยเลือกการ์ด */
  chooseHack(i) {
    if (this.mode !== 'hack') throw new Error('ไม่ได้อยู่ในหน้าเลือกแฮ็ก');
    if (this.chosenHack) throw new Error('เลือกแฮ็กไปแล้ว เปลี่ยนไม่ได้');
    if (!this.hackChoices[i]) throw new Error('ไม่มีแฮ็กนี้');
    this.chosenHack = this.hackChoices[i]; this.hackChoices = [];
  }
  applyHack(card) {
    if (this.mode !== 'hack' || !this.chosenHack) throw new Error('ต้องเลือกแฮ็กก่อน');
    if (!this.socketable.includes(card)) throw new Error('การ์ดใบนี้ใส่แฮ็กไม่ได้');
    card.hack = this.chosenHack; this.emit({ type: 'hack', card }); this.skipHack();
  }
  skipHack() {
    if (this.mode !== 'hack') throw new Error('ไม่ได้อยู่ในหน้าเลือกแฮ็ก');
    this.hackChoices = []; this.chosenHack = null; this.#resume();
  }
  /* อัปเกรด: การ์ดหลัก (ช่องแฮ็กว่าง) + การ์ดส่วนผสม → การ์ดวิวัฒนาการที่ใช้พลังงานสูง */
  #recipeState(recipe, cards) {
    const base = cards.find(card => card.key === recipe.base && !card.hack);
    const item = cards.find(card => card.key === recipe.item && card !== base);
    const result = CardLibrary.make(recipe.result);
    return { base, item, result, hasMana: result.cost <= this.player.maxMana };
  }
  get evolutions() {
    const cards = this.player.deck.cards;
    return RECIPES.map(recipe => {
      const { base, item, result, hasMana } = this.#recipeState(recipe, cards);
      return {
        base: CardLibrary.make(recipe.base), item: CardLibrary.make(recipe.item), result,
        hasBase: !!base, hasItem: !!item, hasMana, ready: !!(base && item && hasMana),
        baseBlocked: !base && cards.some(card => card.key === recipe.base),
      };
    });
  }
  #fuse(i) {
    const { deck } = this.player;
    const { base, item, result, hasMana } = this.#recipeState(RECIPES[i], deck.cards);
    if (!base || !item) throw new Error('ส่วนผสมไม่ครบ');
    if (!hasMana) throw new Error('พลังงานสูงสุดไม่พอ');
    deck.removeCard(base); deck.removeCard(item); deck.addCard(result);
    this.emit({ type: 'evolve', card: result });
  }
  #checkExit() {
    if (this.mode !== 'explore' || this.map.entityAt(this.x, this.y)) return;
    if (this.x !== this.map.exit.x || this.y !== this.map.exit.y) return;
    if (this.floor >= Run.MAX_FLOOR) { this.mode = 'won'; this.emit({ type: 'victory' }); return; }
    this.floor++; this.player.restoreHp(10); this.#loadFloor();
  }
}

if (typeof module !== 'undefined') {
  module.exports = { Random, EventBus, Card, AttackCard, ExecuteCard, RecklessCard, BlockCard, HealCard, DrawCard, ManaCard, WildCard, BuffCard, CompanionCard, Companion, CoderFriend, AssistantFriend, Hack, PowerHack, GuardHack, DrawHack, ManaHack, Profile, Role, ROLES, LEVELS, MapGenerator, MazeGenerator, RoomsGenerator, HallGenerator, RingGenerator, LifestealCard, MultiHitCard, HybridCard, StatusCard, RecursionCard, CardLibrary,
    Deck, ComboTracker, Combatant, Player, Intent, AttackIntent, BlockIntent, DrainIntent, Enemy, SyntaxBug, GhostTeammate, DeadlineDemon,
    FinalExam, Combat, MapEntity, EnemyGroup, Locker, CoffeeMachine, DungeonMap, Run, RunStats };
}
