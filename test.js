const assert = require('assert');
const L = require('./logic.js');
const { Random, Run, DungeonMap, Card, Combatant, Intent, MapEntity, ComboTracker, Deck, CardLibrary, Player, Combat, EventBus,
  GhostTeammate, SyntaxBug, AttackCard, ExecuteCard } = L;

function closeMenus(run) {
  if (run.mode === 'hack') { run.chooseHack(0); run.applyHack(run.socketable[0]); }
  if (run.mode === 'gift') run.takeGift(true);
  if (run.mode === 'upgrade') run.takeUpgrade(true);
  while (run.mode === 'reward') run.pickReward(null);
}
// abstract classes
for (const C of [Card, Combatant, Intent, MapEntity, L.Enemy, L.Hack, L.Companion]) assert.throws(() => new C('x', 'x', 1, 'x', 'x'), TypeError);

// combo
{
  const c = new ComboTracker();
  assert.strictEqual(c.register(1), false); assert.strictEqual(c.multiplier, 1);
  assert.strictEqual(c.register(2), true); assert.strictEqual(c.multiplier, 2);
  assert.strictEqual(c.register(3), true); assert.strictEqual(c.multiplier, 3);
  assert.strictEqual(c.register(3), false); assert.strictEqual(c.multiplier, 1);
  assert.strictEqual(c.nextCost, 4);
}
// deck conserves cards & reshuffles
{
  const rng = new Random(5); const d = new Deck(CardLibrary.starterDeck(), rng);
  for (let i = 0; i < 6; i++) { d.drawCards(5); while (d.hand.length) d.playAt(0); assert.strictEqual(d.size, 6); }
}
// Deck preview groups across piles while keeping different installed hacks separate.
{
  const rng = new Random(22);
  const deck = Deck.fromJSON({
    draw: ['heavy', 'slash+power'], hand: ['slash'], discard: ['save', 'slash', 'slash+guard', 'slash+power'],
  }, rng);
  const before = JSON.stringify(deck);
  const groups = deck.summary;
  assert.deepStrictEqual(groups.map(group => group.card.cost), [0, 1, 1, 1, 2]);
  assert.deepStrictEqual(Object.fromEntries(groups.filter(({ card }) => card.key === 'slash')
    .map(({ card, count }) => [card.hack?.key ?? 'plain', count])), { power: 2, plain: 2, guard: 1 });
  assert.strictEqual(groups.reduce((total, group) => total + group.count, 0), deck.size);
  assert.strictEqual(JSON.stringify(deck), before);
}

// Real combat and locker events update run stats, including after save and reload.
{
  const run = new Run({ rng: new Random(22) });
  run.player.deck = Deck.fromJSON({ draw: ['guard', 'slash', 'focus'], hand: [], discard: [] }, run.rng);
  const fight = current => {
    const target = new SyntaxBug();
    target.setHp(10);
    current.startCombat(new L.EnemyGroup([target]));
    current.playCard(current.player.deck.hand.findIndex(card => card.key === 'focus'), target);
    current.playCard(current.player.deck.hand.findIndex(card => card.key === 'slash'), target);
    closeMenus(current);
    assert.strictEqual(current.mode, 'explore');
  };
  fight(run);
  assert.strictEqual(run.stats.highestCombo, 2);
  assert.strictEqual(run.stats.fightsWon, 1);
  run.openLocker('upgrade');
  run.takeUpgrade(false);
  assert.strictEqual(run.stats.upgrades, 0);
  const saved = JSON.parse(JSON.stringify(run));
  const loaded = Run.fromJSON(saved);
  assert.deepStrictEqual(loaded.stats.toJSON(), run.stats.toJSON());
  fight(loaded);
  loaded.openLocker('upgrade');
  loaded.takeUpgrade(true);
  assert.deepStrictEqual(loaded.stats.toJSON(), { highestCombo: 2, fightsWon: 2, upgrades: 1, partial: false });

  delete saved.stats;
  const legacy = Run.fromJSON(saved);
  assert.deepStrictEqual(legacy.stats.toJSON(), { highestCombo: 0, fightsWon: 0, upgrades: 0, partial: true });
  fight(legacy);
  assert.strictEqual(Run.fromJSON(JSON.parse(JSON.stringify(legacy))).stats.partial, true);
  assert.strictEqual(legacy.stats.fightsWon, 1);
  assert.strictEqual(new Run().stats.fightsWon, 0);

  loaded.player.setHp(1);
  loaded.startCombat(new L.EnemyGroup([new SyntaxBug()]));
  loaded.endTurn();
  assert.strictEqual(loaded.mode, 'lost');
  assert.strictEqual(loaded.stats.fightsWon, 2);
}

// combat mechanics: block, pierce, execute, combo refund
{
  const rng = new Random(9), bus = new EventBus(); const p = new Player(rng);
  const e = new GhostTeammate(); const combat = new Combat(p, [e], rng, bus); combat.start();
  e.gainBlock(5); assert.deepStrictEqual(e.takeDamage(8), { dealt: 3, absorbed: 5 });
  e.gainBlock(5); assert.strictEqual(e.takeDamage(4, { pierce: true }).dealt, 4);
  const ex = new ExecuteCard('x', 3, 12); const hurt = new GhostTeammate(); hurt.takeDamage(20);
  assert.strictEqual(ex.damageFor(hurt), 24); assert.strictEqual(ex.damageFor(new GhostTeammate()), 12);
  p.loseHp(9999); assert.strictEqual(p.hp, 1); // loseHp ไม่ฆ่า
}
// การ์ดที่เหลือในมือต้องไม่ติดไปการต่อสู้ถัดไป และการ์ดต้องไม่หาย
{
  const rng = new Random(11), bus = new EventBus(), p = new Player(rng);
  const first = new Combat(p, [new SyntaxBug()], rng, bus); first.start();
  first.enemies[0].takeDamage(16);
  let guard = 0;
  while (!first.isOver) {
    assert(++guard < 50);
    const i = p.deck.hand.findIndex(c => c.type === 'attack' && c.cost <= p.mana);
    if (i >= 0) first.playCard(i, first.enemies[0]); else first.endTurn();
  }
  assert.strictEqual(first.result, 'won');
  assert.strictEqual(p.deck.hand.length, 0);
  assert.strictEqual(p.deck.size, 6);
  new Combat(p, [new SyntaxBug()], rng, bus).start();
  assert.strictEqual(p.deck.hand.length, 5);
}
// เลเวล: XP สะสมและข้ามได้หลายเลเวล
{
  const p = new Player(new Random(1));
  assert.strictEqual(p.gainXp(34), 0); assert.strictEqual(p.level, 1);
  assert.strictEqual(p.gainXp(1), 1); assert.strictEqual(p.level, 2); assert.strictEqual(p.xp, 0);
  assert.strictEqual(p.gainXp(125), 2); assert.strictEqual(p.level, 4); assert.strictEqual(p.xp, 10);
}
// บันทึก/โหลด: ได้เกมเดิมทุกอย่าง และสุ่มต่อได้เหมือนเดิม
for (let s = 1; s <= 30; s++) {
  const run = new Run({ rng: new Random(s) }); run.player.name = 'ทดสอบ'; run.player.loseHp(13); run.player.gainXp(40);
  run.player.deck.addCard(CardLibrary.make('whirl')); run.move(1); closeMenus(run);
  if (run.mode !== 'explore') { assert.throws(() => run.toJSON()); continue; }
  const text = JSON.stringify(run), back = Run.fromJSON(JSON.parse(text));
  assert.strictEqual(JSON.stringify(back), text);
  assert.strictEqual(back.rng.next(), run.rng.next());
  assert.strictEqual(back.player.hp, run.player.hp); assert.strictEqual(back.player.level, 2);
  back.player.deck.drawCards(5); run.player.deck.drawCards(5);
  assert.deepStrictEqual(back.player.deck.hand.map(c => c.name), run.player.deck.hand.map(c => c.name));
}
assert.throws(() => Run.fromJSON({ version: 99 }));
// การ์ดว่าง: เติมช่องโดยไม่เพิ่มตัวคูณ (1 → W → 3)
{
  const c = new ComboTracker(); c.register(1); assert.strictEqual(c.register(0, true), false); assert.strictEqual(c.multiplier, 1);
  assert.strictEqual(c.register(3), true); assert.strictEqual(c.multiplier, 2); assert.deepStrictEqual(c.chain, [1, 'W', 3]);
  assert.strictEqual(c.register(1), false); assert.deepStrictEqual(c.chain, [1]);
}
// แฮ็ก เพื่อนร่วมทีม บัฟ
{
  const setup = () => { const rng = new Random(3), bus = new EventBus(), p = new Player(rng), e = new L.FinalExam(), c = new Combat(p, [e], rng, bus); c.start(); p.mana = 9; p.deck.discardHand(); return { p, e, c }; };
  const put = (p, card) => { p.deck.addCard(card); let i; while ((i = p.deck.hand.indexOf(card)) < 0) { if (p.deck.hand.length > 8) p.deck.playAt(0); p.deck.drawCards(1); } return i; };
  let { p, e, c } = setup(); const a = CardLibrary.make('slash'); a.hack = new L.PowerHack(); c.playCard(put(p, a), e); assert.strictEqual(e.maxHp - e.hp, 9);
  ({ p, e, c } = setup()); const g = CardLibrary.make('slash'); g.hack = new L.GuardHack(); c.playCard(put(p, g), e); assert.strictEqual(p.block, 4);
  ({ p, e, c } = setup()); c.companions.push(new L.CoderFriend(), new L.AssistantFriend()); c.playCard(put(p, CardLibrary.make('slash')), e); assert.strictEqual(e.maxHp - e.hp, 9); assert.strictEqual(p.block, 0);
  ({ p, e, c } = setup()); c.buff = 0.5; c.playCard(put(p, CardLibrary.make('slash')), e); assert.strictEqual(e.maxHp - e.hp, 9);
}
// อัปเกรด: ใช้ส่วนผสม 2 ใบ ได้ 1 ใบ ช่องแฮ็กต้องว่าง และพลังงานสูงสุดต้องพอ
{
  const run = new Run({ rng: new Random(4) }), d = run.player.deck, n = d.size;
  for (const c of d.cards.filter(c => c.key === 'slash')) c.hack = new L.PowerHack();
  assert.throws(() => run.openLocker('upgrade'));
  const auto = () => run.evolutions.find(e => e.result.key === 'autocomplete');
  assert.deepStrictEqual([auto().hasBase, auto().baseBlocked, auto().hasItem, auto().hasMana, auto().ready], [false, true, true, true, false]);
  d.cards.find(c => c.key === 'slash').hack = null; run.openLocker('upgrade'); run.takeUpgrade(true);
  assert.strictEqual(d.size, n - 1); assert(d.cards.some(c => c.key === 'autocomplete' && c.evolved && c.cost === 3)); assert(!d.cards.some(c => c.key === 'focus'));
  d.addCard(CardLibrary.make('heavy')); d.addCard(CardLibrary.make('insight'));
  const rubberduck = () => run.evolutions.find(e => e.result.key === 'rubberduck');
  assert.deepStrictEqual([rubberduck().hasBase, rubberduck().hasItem, rubberduck().hasMana, rubberduck().ready], [true, true, false, false]);
  run.player.level = 3;
  assert(rubberduck().hasMana && rubberduck().ready);
  run.player.level = 1; assert(run.evolutions.every(e => e.result.cost >= 3));
  // แฮ็ก: เลือกแล้วเปลี่ยนไม่ได้
  run.openLocker('hack'); const target = run.socketable[0], first = run.hackChoices[1];
  assert.throws(() => run.applyHack(target));
  run.chooseHack(1); assert.throws(() => run.chooseHack(0)); assert.strictEqual(run.hackChoices.length, 0);
  run.applyHack(target); assert.strictEqual(target.hack, first); assert(!run.socketable.includes(target)); assert.strictEqual(run.mode, 'explore');
}
// Power Hack is offered only with a compatible target; other hacks still work on status cards.
{
  const run = new Run({ rng: new Random(3) }), deck = run.player.deck;
  const attack = deck.cards.find(card => card.key === 'slash');
  const status = CardLibrary.make('stall');
  deck.addCard(status);
  const power = new L.PowerHack();
  run.mode = 'hack';
  run.hackChoices = [power];
  run.chooseHack(0);
  assert(run.socketable.includes(attack));
  assert(!run.socketable.includes(status));
  assert.throws(() => run.applyHack(status));
  run.applyHack(attack);
  assert.strictEqual(attack.hack, power);

  for (const card of deck.cards) if (card !== status) deck.removeCard(card);
  run.openLocker('hack');
  assert.strictEqual(run.hackChoices.length, 3);
  assert(!run.hackChoices.some(hack => hack.key === 'power'));
  run.chooseHack(0);
  run.applyHack(status);
  assert(status.hack);
}
// ล็อกเกอร์: ครบ 3 แบบ และอัปเกรดต้องมีการ์ดครบ
{
  const kinds = new Set();
  for (let s = 1; s <= 60; s++) { const run = new Run({ rng: new Random(s) }); run.openLocker(); kinds.add(run.mode); const n = run.player.deck.size, m = run.mode; closeMenus(run);
    assert.strictEqual(run.mode, 'explore'); assert.strictEqual(run.player.deck.size, n + { gift: 1, hack: 0, upgrade: -1 }[m]); }
  assert.deepStrictEqual([...kinds].sort(), ['gift', 'hack', 'upgrade']);
  const poor = new Run({ rng: new Random(2) }); for (const c of poor.player.deck.cards.filter(c => ['focus'].includes(c.key))) poor.player.deck.removeCard(c);
  assert(!poor.lockerOptions.includes('upgrade')); assert.throws(() => poor.openLocker('upgrade'));
  for (let i = 0; i < 40; i++) { poor.openLocker(); assert.notStrictEqual(poor.mode, 'upgrade'); if (poor.mode === 'gift') poor.takeGift(false); else poor.skipHack(); }
}
// ศัตรูชั้นสูงแข็งแรงขึ้น และโหลดเซฟแล้วเท่าเดิม
{
  const a = new GhostTeammate(), b = new GhostTeammate().atFloor(3); assert(b.maxHp > a.maxHp && b.hp === b.maxHp && b.might > 1);
  const m = DungeonMap.generate(new Random(5), 3), n = DungeonMap.fromJSON(JSON.parse(JSON.stringify(m)));
  for (const [k, e] of m.entities) if (e.enemies) assert.deepStrictEqual(n.entities.get(k).enemies.map(x => [x.maxHp, x.might]), e.enemies.map(x => [x.maxHp, x.might]));
}
// เลเวลกับพลังงาน: การ์ด cost 2 มาเลเวล 3
{
  const p = new Player(new Random(1)), mana = []; for (let l = 1; l <= 9; l++) { p.level = l; mana.push(p.maxMana); }
  assert.deepStrictEqual(mana, [3, 3, 4, 4, 5, 5, 6, 6, 7]);
  const top = level => { let m = 0; const rng = new Random(level); for (let i = 0; i < 400; i++) for (const c of CardLibrary.rewardChoices(rng, 3, level)) m = Math.max(m, c.cost); return m; };
  assert.deepStrictEqual([1, 2, 3, 4, 5, 7, 9].map(top), [1, 1, 2, 2, 3, 4, 5]);
  assert(CardLibrary.starterDeck().every(c => c.cost <= 1));
}
// การ์ดใหม่: ดูดเลือด ตีหลายครั้ง ลูกผสม รีเคอร์ชัน สถานะ
{
  const mk = () => { const rng = new Random(3), p = new Player(rng), e = new L.FinalExam(), c = new Combat(p, [e], rng, new EventBus()); c.start(); return { p, e, c }; };
  const go = (key, o = mk(), mult = 1) => { CardLibrary.make(key).play({ player: o.p, combat: o.c, target: o.e, mult }); return o; };
  let o = mk(); o.p.loseHp(20); go('leech', o); assert.strictEqual(o.e.maxHp - o.e.hp, 6); assert.strictEqual(o.p.hp, 53);
  o = go('loop'); assert.strictEqual(o.e.maxHp - o.e.hp, 8);
  o = go('pair'); assert.strictEqual(o.e.maxHp - o.e.hp, 8); assert.strictEqual(o.p.block, 8);
  o = mk(); o.p.combo.register(1); o.p.combo.register(2); go('recurse', o); assert.strictEqual(o.e.maxHp - o.e.hp, 19);
  o = go('exploit'); assert.strictEqual(o.c.dealDamage(o.p, o.e, 10), 15);
  o = go('stall'); o.p.block = 0; assert.strictEqual(o.c.dealDamage(o.e, o.p, 10), 6); o.c.endTurn(); assert.strictEqual(o.e.weak, 1);
}
// การ์ดว่างต้องหายาก: ไม่อยู่ในสำรับเริ่มต้น และออกน้อยกว่าใบอื่นชัดเจน
{
  assert(!CardLibrary.starterDeck().some(c => c.wild));
  const rng = new Random(8), seen = {}; for (let i = 0; i < 6000; i++) for (const c of CardLibrary.rewardChoices(rng, 3)) seen[c.key] = (seen[c.key] ?? 0) + 1;
  assert(seen.wild > 0 && seen.wild < seen.slash * 0.4, 'wild ' + seen.wild + ' slash ' + seen.slash);
}
// โปรไฟล์: ซื้อ คืนเงิน และข้อมูลเสียไม่ทำให้พัง
{
  const p = new L.Profile({ coins: 100 }); assert(p.buy('hp')); assert(p.buy('hp')); assert.strictEqual(p.coins, 10); assert(!p.buy('hp'));
  assert.strictEqual(new Run({ rng: new Random(1), profile: p }).player.hp, 80);
  p.refund(); assert.strictEqual(p.coins, 100); assert.strictEqual(new L.Profile({ coins: 'x', levels: { hp: 99 } }).level('hp'), 5);
  assert.strictEqual(new L.Profile(null).coins, 0);
}
// dungeon connectivity: ทุกเอนทิตี้เดินถึงได้
const layouts = new Set();
for (let s = 1; s <= 100; s++) for (let f = 1; f <= L.LEVELS.length; f++) {
  const m = DungeonMap.generate(new Random(s), f);
  const seen = new Set([m.key(m.start.x, m.start.y)]), q = [[m.start.x, m.start.y]]; layouts.add(m.layout);
  assert(!m.isWall(m.start.x, m.start.y)); assert(!m.entityAt(m.start.x, m.start.y));
  for (let i = 0; i < m.w; i++) assert(m.isWall(i, 0) && m.isWall(i, m.h - 1) && m.isWall(0, i) && m.isWall(m.w - 1, i));   // ขอบปิดเสมอ
  while (q.length) { const [x, y] = q.shift(); for (const [dx, dy] of DungeonMap.DIRS) { const k = m.key(x + dx, y + dy); if (!m.isWall(x + dx, y + dy) && !seen.has(k)) { seen.add(k); q.push([x + dx, y + dy]); } } }
  for (const k of m.entities.keys()) assert(seen.has(k)); assert(seen.has(m.key(m.exit.x, m.exit.y)));
}

assert.deepStrictEqual([...layouts].sort(), ['hall', 'maze', 'ring', 'rooms']);
for (const C of [L.Role, L.MapGenerator]) assert.throws(() => new C('x', 1), TypeError);
// บทบาท: สำรับเริ่มไม่ซ้ำ การ์ดราคาถูก โหลดเซฟแล้วยังเป็นบทบาทเดิม และความสามารถทำงาน
{
  assert.strictEqual(new Set(L.ROLES.map(r => r.starter.join())).size, 5);
  for (const role of L.ROLES) {
    assert(role.makeDeck().every(c => c.cost <= 1));
    const run = new Run({ rng: new Random(7), role }); assert.strictEqual(run.player.maxHp, role.maxHp);
    const back = Run.fromJSON(JSON.parse(JSON.stringify(run))); assert.strictEqual(back.player.role, role); assert.strictEqual(back.player.power, run.player.power); assert.strictEqual(back.player.goldMult, run.player.goldMult);
  }
  const by = k => L.ROLES.find(r => r.key === k), begin = k => { const rng = new Random(2), p = new Player(rng, by(k)); new Combat(p, [new SyntaxBug()], rng, new EventBus()).start(); return p; };
  assert.strictEqual(begin('sec').block, 5); assert.strictEqual(begin('res').deck.hand.length, 7); assert.strictEqual(begin('dev').deck.hand.length, 5);
  assert(begin('owl').power > 1 && begin('lead').goldMult > 1);
}

// bots
function pathStep(run, goal) {
  const m = run.map, prev = new Map([[m.key(run.x, run.y), null]]), q = [[run.x, run.y]];
  while (q.length) { const [x, y] = q.shift(); if (x === goal.x && y === goal.y) break;
    DungeonMap.DIRS.forEach(([dx, dy], d) => { const nx = x + dx, ny = y + dy, k = m.key(nx, ny); if (!m.isWall(nx, ny) && !prev.has(k)) { prev.set(k, [x, y, d]); q.push([nx, ny]); } }); }
  let cur = [goal.x, goal.y], step = null;
  while (true) { const p = prev.get(m.key(...cur)); if (!p) return null; if (p[0] === run.x && p[1] === run.y) { step = p[2]; break; } cur = [p[0], p[1]]; }
  return step;
}
function explore(run, fightAll) {
  const m = run.map;
  let goal = run._goal;
  if (!goal || run._goalFloor !== run.floor || !(m.entityAt(goal.x, goal.y) || (goal.x === m.exit.x && goal.y === m.exit.y))) {
    const targets = [...m.entities.keys()].map(k => k.split(',').map(Number)).filter(([x, y]) => !(x === m.exit.x && y === m.exit.y));
    goal = (fightAll && targets.length) ? { x: targets[0][0], y: targets[0][1] } : m.exit;
    run._goal = goal; run._goalFloor = run.floor;
  }
  const d = pathStep(run, goal); assert(d !== null);
  const diff = (d - run.dir + 4) % 4;
  if (diff === 0) run.move(1); else if (diff === 1) run.turn(1); else run.turn(-1);
}
function fight(run, smart, rng) {
  const c = run.combat, p = run.player; let guard = 0, plays = 0, turn = 1;
  while (run.mode === 'combat') {
    assert(++guard < 4000); if (c.turn !== turn) { turn = c.turn; plays = 0; }
    const hand = ++plays > 40 ? [] : p.deck.hand; const ok = hand.map((card, i) => ({ card, i })).filter(({ card }) => card.cost <= p.mana);
    let pick = null;
    if (ok.length) {
      if (smart) {
        const incoming = c.livingEnemies.reduce((s, e) => s + (e.intent.constructor.name === 'BlockIntent' ? 0 : e.intent.value), 0);
        const wantBlock = p.block < incoming * 0.7;
        const nc = p.combo.nextCost;
        const score = ({ card }) => (card.wild ? (nc !== null && !hand.some(h => h.cost === nc && !h.wild) ? 4 : -9) : 0) + (card.type === 'friend' ? 4 : 0) + (card.cost === nc ? 5 : 0) + (card.type === 'block' ? (wantBlock ? 4 : -2) : 0) + (card.type === 'attack' ? 2 + card.cost * 0.3 : 0)
          + (card.type === 'heal' ? (p.hp < p.maxHp - 15 ? 3 : -3) : 0) + (card.cost === 0 ? 3 : 0) + (card.type === 'utility' ? 1 : 0);
        pick = ok.sort((a, b) => score(b) - score(a))[0];
      } else pick = rng.pick(ok);
    }
    if (pick && (smart || rng.chance(0.9))) { const tgt = c.livingEnemies.sort((a, b) => a.hp - b.hp)[0]; run.playCard(pick.i, tgt); }
    else run.endTurn();
  }
}
function play(seed, smart, role = L.ROLES[0]) {
  const rng = new Random(seed), run = new Run({ rng, role }); let guard = 0;
  while (run.mode !== 'won' && run.mode !== 'lost') {
    if(++guard>20000){console.log("STUCK",seed,smart,run.mode,run.floor,run.x,run.y,run.dir,run.map.exit,run.player.hp, run.combat&&run.combat.result);process.exit(1)}
    if (run.mode === 'explore') explore(run, true);
    else if (run.mode === 'combat') fight(run, smart, rng);
    else if (['hack', 'gift', 'upgrade'].includes(run.mode)) closeMenus(run);
    else if (run.mode === 'reward') run.pickReward(smart || rng.chance(0.5) ? rng.int(0, 2) : null);
    const pp = run.player; assert(pp.hp >= 1 || run.mode === 'lost' || pp.hp === 0);
  }
  return { mode: run.mode, floor: run.floor, deck: run.player.deck.size };
}
const N = 200;
for (const smart of [false, true]) {
  let w = 0, fl = 0; for (let i = 1; i <= N; i++) { const r = play(i, smart); if (r.mode === 'won') w++; fl += r.floor; }
  console.log(`${smart ? 'smart' : 'random'} bot: win ${(w / N * 100).toFixed(0)}%  avg floor reached ${(fl / N).toFixed(2)}`);
}
for (const role of L.ROLES) { let w = 0; for (let i = 1; i <= 150; i++) if (play(i, true, role).mode === 'won') w++; console.log(`smart bot as ${role.key}: win ${(w / 150 * 100).toFixed(0)}%`); }
console.log('ALL TESTS PASSED');
