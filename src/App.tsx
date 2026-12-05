import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEventHandler, type ReactNode } from 'react';
import { AttackIntent, BlockIntent, LEVELS, Profile, ROLES, Run, type Card, type Combatant, type Enemy } from '../logic.js';
import Dungeon, { Minimap, enemyX } from './Dungeon';
import { Game, preview, unlocksAt } from './game';
import { CardArt, PixelSprite, Px } from './pixel';
import ClickSpark from './reactbits/ClickSpark';
import CountUp from './reactbits/CountUp';
import DecryptedText from './reactbits/DecryptedText';
import LetterGlitch from './reactbits/LetterGlitch';
import PixelCard from './reactbits/PixelCard';
import TiltedCard from './reactbits/TiltedCard';

const game = new Game();
if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game;

const TYPE_LABEL = { attack: 'โจมตี', block: 'ป้องกัน', heal: 'ฟื้นพลัง', utility: 'กลยุทธ์', wild: 'ไวลด์', friend: 'เพื่อน' };
const GLITTER = { attack: ['#ffb04a', '#ff7a3c', '#ffe08a'], block: ['#a5dcff', '#5aa9ec', '#e2f5ff'], heal: ['#c6f08a', '#6ccf6a', '#f0ffd0'], utility: ['#ffd75e', '#c58cff', '#fff0b0'], wild: ['#ffffff', '#c8c8e6', '#ffd75e'], friend: ['#7ff0d8', '#2fc0b0', '#ffe08a'] };
const SPARKS = ['#ffd75e', '#ff7a3c', '#fff8e0'];
const cardIds = new WeakMap<Card, number>();
let nextCard = 1;
const cardId = (c: Card) => { if (!cardIds.has(c)) cardIds.set(c, nextCard++); return cardIds.get(c)!; };
/** Drop focus after a mouse click so Space/Enter keep meaning "end turn". */
const blurMouse = (e: React.MouseEvent) => { if (e.detail) (e.currentTarget as HTMLElement).blur(); };

const cardShortcut = (code: string) => /^(Digit|Numpad)[1-9]$/.test(code) ? Number(code.slice(-1)) - 1 : -1;

const Num = ({ v }: { v: number }) => <CountUp to={v} from={v} duration={0.4} trigger="load" />;

function CardFace({ card, inCombat = true, hint }: { card: Card; inCombat?: boolean; hint?: string }) {
  const p = preview(card, game, inCombat);
  return (
    <span className="face">
      <span className="name">{card.name}</span>
      <CardArt card={card} />
      <span className={`ribbon ${card.rare ? 'rare' : ''}`}>{card.rare ? 'RARE' : TYPE_LABEL[card.type]}</span>
      <span className="text">
        {p.unit && <span className="effect"><b className={p.boosted ? 'boost' : ''}>{p.value}</b> {p.unit}</span>}
        {p.note && <span className="note">{p.note}</span>}
      </span>
      <span className="cost"><b>{card.wild ? 'W' : card.cost}</b></span>
      <span className={`socket ${card.hack?.key ?? ''}`} title={card.hack ? `${card.hack.name}: ${card.hack.text}` : 'ช่องแฮ็กว่าง'} />
      {hint && <kbd>{hint}</kbd>}
    </span>
  );
}
const CardBack = () => <span className="cardback"><b>ACS</b></span>;

function HandCard({ card, i, n }: { card: Card; i: number; n: number }) {
  const { player } = game.run, poor = card.cost > player.mana, off = i - (n - 1) / 2, { combos } = preview(card, game);
  const hot = combos && !poor;
  const [hovered, setHovered] = useState(false);
  return (
    <button
      className={`handcard ${hot ? 'combo' : ''}`} disabled={poor || (game.busy && game.enemyPhase)}
      style={{ '--rot': `${(off * 12) / Math.max(n, 4)}deg`, '--drop': `${Math.round((off * off * 40) / (n * n))}px`, '--i': i, '--n': n, zIndex: i } as CSSProperties}
      onClick={e => { blurMouse(e); game.requestCard(card); }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
    >
      <span className="handcard-visual">
        {hot && <em className="combo-tag">COMBO</em>}
        <PixelCard className={`card ${card.type} ${card.evolved ? 'evolved' : ''}`} colors={GLITTER[card.type]} gap={6} pixelSize={3} speed={40} radius={0} glow={0} spotlight={0} noFocus intro={false} trigger={hot || (hovered && !poor) ? 'always' : 'hover'}>
          <CardFace card={card} hint={i < 9 ? String(i + 1) : undefined} />
        </PixelCard>
      </span>
    </button>
  );
}

const Pops = ({ target }: { target: Combatant }) => (
  <div className="pops" aria-hidden="true">
    {game.pops.filter(p => p.target === target).map(p => <span key={p.id} className={`pop ${p.kind}`}>{p.text}</span>)}
  </div>
);

const Hp = ({ hp, max, n }: { hp: number; max: number; n: number }) => (
  <div className="bar" style={{ '--n': n } as CSSProperties}><i style={{ width: `${(hp / max) * 100}%` }} /></div>
);

function Plates() {
  const c = game.run.combat!, n = c.enemies.length;
  return (
    <>
      {c.enemies.map((e, i) => {
        const s = game.stat(e), boss = e.maxHp > 100, sel = game.selected === e;
        return (
          <div key={i} className={`foe ${boss ? 'boss' : ''}`} style={{ left: `${enemyX(i, n) * 100}%` }}>
            <button className={`foe-hit ${sel ? 'sel' : ''}`} disabled={!s.alive} aria-pressed={sel}
              aria-label={`เลือกเป้าหมาย ${e.name} HP ${s.hp}/${e.maxHp} ${e.intent?.label ?? ''}`}
              onClick={ev => { blurMouse(ev); game.select(e); }} />
            <Pops target={e} />
            {s.alive && (
              <>
                {e.intent && (
                  <div className={`intent ${e.intent instanceof BlockIntent ? 'def' : ''} ${game.acting === e ? 'now' : ''}`}>
                    <Px name={e.intent instanceof BlockIntent ? 'shield' : e.intent instanceof AttackIntent ? 'sword' : 'drop'} />
                    <span>{e.weak > 0 && !(e.intent instanceof BlockIntent) ? e.intent.label.replace(/\d+/, String(Math.round(e.intent.value * 0.6))) : e.intent.label}</span>
                  </div>
                )}
                <div className="plate">
                  <div className="plate-row"><b>{e.name}</b>{s.block > 0 && <span className="block"><Px name="shield" />{s.block}</span>}</div>
                  {(e.weak > 0 || e.vuln > 0) && <div className="status-row">{e.weak > 0 && <span className="weak">อ่อนแรง {e.weak}</span>}{e.vuln > 0 && <span className="vuln">เปราะบาง {e.vuln}</span>}</div>}
                  <Hp hp={s.hp} max={e.maxHp} n={boss ? 20 : 10} />
                  <small>{s.hp}/{e.maxHp}</small>
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}

function ComboChain() {
  const { combo, deck, mana } = game.run.player;
  const next = combo.nextCost, chain = combo.chain;
  const hand = deck.hand;
  const first = hand.find(card => !card.wild && card.cost === 0);
  const second = hand.find(card => card.cost === 1 && card.cost <= mana);
  return (
    <div className={`chain ${combo.level ? 'hot' : ''}`} aria-label={next === null ? 'ยังไม่มีคอมโบ' : `คอมโบ x${combo.multiplier} ต่อด้วยการ์ดค่า ${next}`}>
      {next === null ? <span className="chain-tip">{first && second
        ? `${first.name} (0) → ${second.name} (1) ได้คอมโบ ×2`
        : 'เล่นการ์ดที่ใช้พลังงานมากกว่าใบก่อนหน้า 1 เพื่อเพิ่มคอมโบ'}</span> : (
        <>
          {chain.slice(-8).map((c, i) => <i key={i} className={`link ${c === 'W' ? 'w' : ''}`}>{c}</i>)}
          <i className="link next">{next}</i>
          <b className="mult" key={combo.multiplier}>x{combo.multiplier}</b>
        </>
      )}
    </div>
  );
}

/** Left of the panel: portrait, name, HP, mana cells, level. */
function Status() {
  const { player } = game.run, s = game.stat(player), low = s.hp <= player.maxHp * 0.3, cells = Math.max(player.maxMana, player.mana);
  return (
    <div className="status">
      <div className={`portrait ${low ? 'low' : ''}`} key={`p${game.shake}`} data-hurt={game.shake > 0 || undefined}>
        <PixelSprite name={player.role.key + (low ? '_tired' : '')} />
        {s.block > 0 && <span className="guard"><Px name="shield" /><Num v={s.block} /></span>}
        {game.mode === 'combat' && game.run.combat && game.run.combat.companions.length > 0 && <ul className="team">{game.run.combat.companions.slice(-5).map((c, i) => <li key={i} className={c.trigger} title={c.name} />)}</ul>}
        <Pops target={player} />
      </div>
      <div className="stats">
        <span className="who-row"><b className="who">{player.name}</b><span className="coins"><Px name="coin" />{player.coins}</span></span>
        <div className="meter" aria-label={`HP ${s.hp} จาก ${player.maxHp}`}>
          <Hp hp={s.hp} max={player.maxHp} n={14} />
          <span className="num"><Px name="heart" /><Num v={s.hp} />/{player.maxHp}</span>
        </div>
        <div className="meter" aria-label={`พลังงาน ${player.mana} จาก ${player.maxMana}`}>
          <span className="cells">{Array.from({ length: cells }, (_, i) => <i key={i} className={i < player.mana ? 'on' : ''} />)}</span>
          <span className="num"><Px name="bolt" />{player.mana}/{player.maxMana}</span>
        </div>
        <div className="level" aria-label={`เลเวล ${player.level} XP ${player.xp} จาก ${player.xpToNext}`}>
          <span><b>LV {player.level}</b><small>{player.xp}/{player.xpToNext} XP</small></span>
          <div className="xp" key={`l${game.levelUps}`}><i style={{ width: `${(player.xp / player.xpToNext) * 100}%` }} /></div>
        </div>
      </div>
    </div>
  );
}

function MapBox({ version }: { version: number }) {
  return <div className="mapbox"><Minimap game={game} version={version} /><b>{game.run.floor}/{Run.MAX_FLOOR} {LEVELS[game.run.floor - 1].name}</b></div>;
}

const Count = ({ n, label, used }: { n: number; label: string; used?: boolean }) => (
  <span className={`count ${used ? 'used' : ''}`}><i className="mini"><CardBack /></i><b>{n}</b> {label}</span>
);

function Table() {
  const [recipesOpen, setRecipesOpen] = useState(false);
  const { player, combat } = game.run, { deck } = player;
  if (game.mode === 'combat' && combat) {
    const hand = deck.hand, hide = game.enemyPhase || combat.result !== null;
    return (
      <div className="table combat-table">
        <ComboChain />
        <div className="hand">{!hide && hand.map((c, i) => <HandCard key={cardId(c)} card={c} i={i} n={hand.length} />)}</div>
        <div className="endrow">
          <Count n={deck.drawCount} label="จั่ว" />
          <button className={`pbtn end ${game.outOfMoves ? 'urge' : ''}`} disabled={game.busy && game.enemyPhase} onClick={e => { blurMouse(e); game.endTurn(); }}>
            {game.enemyPhase ? 'รอศัตรู...' : 'จบเทิร์น'}
          </button>
          <Count n={deck.discardCount} label="ทิ้ง" used />
        </div>
      </div>
    );
  }
  return (
    <div className="table walk">
      <div className="pad" role="group" aria-label="การเดิน">
        <button className="pbtn" onClick={() => game.turn(-1)} aria-label="หันซ้าย (Q)"><Px name="left" /><kbd>Q</kbd></button>
        <button className="pbtn" onClick={() => game.move(1)} aria-label="เดินหน้า (W)"><Px name="up" /><kbd>W</kbd></button>
        <button className="pbtn" onClick={() => game.turn(1)} aria-label="หันขวา (E)"><Px name="right" /><kbd>E</kbd></button>
        <button className="pbtn back" onClick={() => game.move(-1)} aria-label="ถอยหลัง (S)"><Px name="down" /><kbd>S</kbd></button>
      </div>
      <div className="endrow">
        <Count n={deck.size} label="การ์ดในสำรับ" />
        {game.mode === 'explore' && <button className="pbtn small" onClick={() => setRecipesOpen(true)}>สูตรอัปเกรด</button>}
      </div>
      {game.mode === 'explore' && recipesOpen && <RecipeBook close={() => setRecipesOpen(false)} />}
    </div>
  );
}

const Dock = ({ version }: { version: number }) => <section className="dock"><Status /><Table /><MapBox version={version} /></section>;

function Modal({ children, label, onClose, onKeyDown, className = '' }: {
  children: ReactNode; label: string; onClose?: () => void; onKeyDown?: KeyboardEventHandler<HTMLDialogElement>; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return <dialog ref={ref} className={`modal ${className}`} aria-label={label} onKeyDown={onKeyDown} onCancel={e => { e.preventDefault(); onClose?.(); }}>{children}</dialog>;
}

function RewardCard({ card, i, onPick = () => game.pick(i) }: { card: Card; i: number; onPick?: () => void }) {
  const [down, setDown] = useState(true); // dealt face down, then flipped
  useEffect(() => { const t = setTimeout(() => setDown(false), 350 + i * 180); return () => clearTimeout(t); }, [i]);
  return (
    <TiltedCard altText={`เลือก ${card.name}: ${card.text}`} captionText="" showTooltip={false} gyroscope={false} flipOnClick={false} flipped={down}
      containerWidth="var(--rw)" containerHeight="var(--rh)" imageWidth="var(--rw)" imageHeight="var(--rh)" radius={0} glareColor={GLITTER[card.type][0]}
      scaleOnHover={1.08} intro={false} onClick={onPick} backContent={<CardBack />}>
      <div className={`card big ${card.type} ${card.evolved ? 'evolved' : ''}`}><CardFace card={card} inCombat={false} hint={String(i + 1)} /></div>
    </TiltedCard>
  );
}

function Reward() {
  const [deckOpen, setDeckOpen] = useState(false);
  const deckButton = useRef<HTMLButtonElement>(null);
  const onKeyDown: KeyboardEventHandler<HTMLDialogElement> = event => {
    if (deckOpen || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const index = cardShortcut(event.code);
    if (index < 0 || index >= game.run.rewardChoices.length) return;
    event.preventDefault();
    game.pick(index);
  };
  const closeDeck = () => {
    setDeckOpen(false);
    requestAnimationFrame(() => deckButton.current?.focus());
  };
  return (
    <>
      <Modal label="เลือกรางวัล" onClose={() => game.pick(null)} onKeyDown={onKeyDown}>
        <h2>เลเวล {game.run.player.level}!</h2>
        {Array.from({ length: game.run.player.pendingPicks }, (_, i) => game.run.player.level - i).flatMap(unlocksAt).map(t => <p key={t} className="unlock">{t}</p>)}
        <p className="sub">เลือกการ์ด 1 ใบเข้าสำรับ{game.run.player.pendingPicks > 1 && ` (เหลืออีก ${game.run.player.pendingPicks} ครั้ง)`}</p>
        <div className="rewards">{game.run.rewardChoices.map((card, index) => <RewardCard key={cardId(card)} card={card} i={index} />)}</div>
        <div className="btns">
          <button className="pbtn small" ref={deckButton} onClick={() => setDeckOpen(true)}>ดูสำรับ</button>
          <button className="pbtn small" onClick={() => game.pick(null)}>ไม่รับการ์ด</button>
        </div>
      </Modal>
      {deckOpen && <DeckPreview close={closeDeck} />}
    </>
  );
}

function DeckPreview({ close }: { close: () => void }) {
  const { deck } = game.run.player;
  return (
    <Modal label="ดูสำรับ" className="book-modal" onClose={close}>
      <header className="book-header">
        <h2>สำรับของคุณ</h2>
        <button className="pbtn small" autoFocus onClick={close}>กลับไปเลือกรางวัล</button>
      </header>
      <p className="sub">{deck.size} ใบ · เรียงตามค่าพลังงาน</p>
      <ul className="book-list" aria-label="การ์ดในสำรับ" tabIndex={0}>
        {deck.summary.map(({ card, count }) => (
          <li key={cardId(card)} className="book-entry deck-entry">
            <span className="book-cost" title={`พลังงาน ${card.cost}`}><Px name="bolt" />{card.wild ? 'W' : card.cost}</span>
            <div className="deck-entry-info">
              <b>{card.name}</b>
              <span>{TYPE_LABEL[card.type]}</span>
              {card.hack && <span className="deck-hack"><i className={`socket ${card.hack.key}`} aria-hidden="true" />{card.hack.name}</span>}
            </div>
            <span className="deck-quantity">{count} ใบ</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function RecipeBook({ close }: { close: () => void }) {
  const { player, evolutions } = game.run;
  return (
    <Modal label="สูตรอัปเกรด" className="book-modal" onClose={close}>
      <header className="book-header">
        <h2>สูตรอัปเกรด</h2>
        <button className="pbtn small" autoFocus onClick={close}>กลับไปสำรวจ</button>
      </header>
      <p className="sub">พลังงานสูงสุดของคุณ <b>{player.maxMana}</b> · ใช้สูตรเมื่อเจอตัวเลือกอัปเกรดในล็อกเกอร์</p>
      <ul className="book-list" aria-label="รายการสูตรอัปเกรด" tabIndex={0}>
        {evolutions.map(e => (
          <li key={e.result.key} className="book-entry recipe-entry">
            <div className="recipe-head">
              <h3>{e.result.name}</h3>
              <span className={e.hasMana ? 'book-cost' : 'book-cost missing'}>ต้องมีพลังงานสูงสุด {e.result.cost}</span>
            </div>
            <ul className="ingredient-list">
              <li><b>{e.base.name}</b><span className={e.hasBase ? 'have' : 'missing'}>{e.hasBase ? 'มีแล้ว' : e.baseBlocked ? 'มีแต่ติดแฮ็ก ต้องใช้ใบช่องว่าง' : 'ยังขาด'}</span></li>
              <li><b>{e.item.name}</b><span className={e.hasItem ? 'have' : 'missing'}>{e.hasItem ? 'มีแล้ว' : 'ยังขาด'}</span></li>
            </ul>
            <span className={e.ready ? 'have' : 'missing'}>{e.ready ? 'สูตรพร้อม' : !e.hasMana ? 'พลังงานสูงสุดยังไม่พอ' : 'ส่วนผสมยังไม่พร้อม'}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** A small static card for pickers and recipes. */
const MiniCard = ({ card, dim }: { card: Card; dim?: boolean }) => (
  <div className={`card mini-card ${card.type} ${card.evolved ? 'evolved' : ''} ${dim ? 'dim-card' : ''}`}><CardFace card={card} inCombat={false} /></div>
);

function HackPicker() {
  const { chosenHack: hack, hackChoices } = game.run;
  if (!hack) return (
    <Modal key="choose" label="เลือกแฮ็ก" className="hack-modal" onClose={() => game.applyHack(null)}>
      <h2>แฮ็กในล็อกเกอร์</h2>
      <p className="sub">เลือก 1 อย่าง เลือกแล้วเปลี่ยนไม่ได้</p>
      <div className="hacks">
        {hackChoices.map((h, i) => <button key={h.key} className="pbtn hack" onClick={() => game.chooseHack(i)}><i className={`socket ${h.key}`} /><b>{h.name}</b><span>{h.text}</span></button>)}
      </div>
      <button className="pbtn hack-skip" onClick={() => game.applyHack(null)}>ไม่รับแฮ็ก</button>
    </Modal>
  );
  return (
    <Modal key="apply" label="เลือกการ์ดที่จะใส่แฮ็ก">
      <h2>ใส่แฮ็กในการ์ดใบไหน?</h2>
      <p className="sub chosen"><i className={`socket ${hack.key}`} />{hack.name}: {hack.text}</p>
      <div className="grid">{game.run.socketable.map(c => <button key={cardId(c)} className="pick" aria-label={`ใส่แฮ็กใน ${c.name}`} onClick={() => game.applyHack(c)}><MiniCard card={c} /></button>)}</div>
    </Modal>
  );
}

function Gift() {
  const card = game.run.gift!;
  return (
    <Modal label="การ์ดฟรี" onClose={() => game.takeGift(false)}>
      <h2>การ์ดฟรี!</h2>
      <p className="sub">{card.rare ? 'การ์ดหายาก!' : 'เจอในล็อกเกอร์'}</p>
      <div className="rewards solo"><RewardCard card={card} i={0} onPick={() => game.takeGift(true)} /></div>
      <div className="btns"><button className="pbtn cta" onClick={() => game.takeGift(true)}>รับการ์ด</button><button className="pbtn small" onClick={() => game.takeGift(false)}>ไม่รับ</button></div>
    </Modal>
  );
}

function Upgrade() {
  const e = game.run.evolutions[game.run.upgradeIndex!];
  return (
    <Modal label="อัปเกรด" className="upgrade-modal" onClose={() => game.takeUpgrade(false)}>
      <h2>อัปเกรด!</h2>
      <p className="sub">ใช้การ์ด 2 ใบนี้รวมเป็นใบที่แรงกว่า</p>
      <div className="recipe ready solo-recipe">
        <div className="recipe-ingredients">
          <MiniCard card={e.base} /><b aria-hidden="true">+</b><MiniCard card={e.item} />
        </div>
        <b className="recipe-equals" aria-hidden="true">=</b>
        <MiniCard card={e.result} />
      </div>
      <div className="btns"><button className="pbtn cta" onClick={() => game.takeUpgrade(true)}>อัปเกรด</button><button className="pbtn small" onClick={() => game.takeUpgrade(false)}>ไม่อัปเกรด</button></div>
    </Modal>
  );
}

function Shop({ close }: { close: () => void }) {
  const p = game.profile, keys = Object.keys(Profile.UPGRADES) as (keyof typeof Profile.UPGRADES)[];
  return (
    <Modal label="สหกรณ์" onClose={close}>
      <h2>สหกรณ์</h2>
      <p className="sub coins"><Px name="coin" />{p.coins} เหรียญ · อัปเกรดถาวรทุกรอบ</p>
      <div className="shop">
        {keys.map(k => (
          <div key={k} className="ware">
            <b>{Profile.UPGRADES[k].name}</b><span>{Profile.UPGRADES[k].text}</span>
            <span className="pips">{Array.from({ length: Profile.MAX }, (_, i) => <i key={i} className={i < p.level(k) ? 'on' : ''} />)}</span>
            <button className="pbtn small" disabled={!p.canBuy(k)} onClick={() => game.buy(k)}>{p.level(k) >= Profile.MAX ? 'เต็มแล้ว' : <><Px name="coin" /> {p.cost(k)}</>}</button>
          </div>
        ))}
      </div>
      <div className="btns"><button className="pbtn small" onClick={() => game.refund()}>คืนอัปเกรดทั้งหมด</button><button className="pbtn small" onClick={close}>ปิด</button></div>
    </Modal>
  );
}

function Ending() {
  const won = game.mode === 'won';
  const { highestCombo, fightsWon, upgrades, partial } = game.run.stats;
  return (
    <Modal label={won ? 'ชนะ' : 'แพ้'} className="results-modal">
      <div className={`grade ${won ? 'a' : 'f'}`} aria-hidden="true">{won ? 'A' : 'F'}</div>
      <h2 className={won ? 'won' : 'lost'}>{won ? 'สอบผ่าน!' : 'เจอกันเทอมหน้า'}</h2>
      <p className="sub">{won ? 'ข้อสอบไฟนอลพ่ายแพ้ ปิดเทอมได้แล้ว' : `ไปถึงชั้น ${game.run.floor} พร้อมการ์ด ${game.run.player.deck.size} ใบ`}</p>
      <dl className="run-results" aria-label="สถิติรอบนี้">
        <div><dt>คอมโบสูงสุด</dt><dd>{highestCombo ? `×${highestCombo}` : '—'}</dd></div>
        <div><dt>ชนะการต่อสู้</dt><dd>{fightsWon} <small>ไฟต์</small></dd></div>
        <div><dt>อัปเกรดการ์ด</dt><dd>{upgrades} <small>ครั้ง</small></dd></div>
      </dl>
      {partial && <p className="sub">สถิติเริ่มนับหลังโหลดเซฟเก่าครั้งแรก</p>}
      <p className="coins"><Px name="coin" />ได้ {game.banked} เหรียญไปใช้ที่สหกรณ์</p>
      <div className="btns"><button className="pbtn cta" onClick={game.start}>เล่นใหม่</button><button className="pbtn small" onClick={game.toTitle}>กลับหน้าแรก</button></div>
    </Modal>
  );
}

const DIAGRAM = `Card (abstract)  play(ctx)                        [Polymorphism]
 ├─ AttackCard → ExecuteCard, RecklessCard, LifestealCard, MultiHitCard, HybridCard, RecursionCard
 └─ BlockCard / HealCard / DrawCard / ManaCard / WildCard / BuffCard / StatusCard / CompanionCard
Hack (abstract) → PowerHack, GuardHack, DrawHack, ManaHack        [Decorator-like]
Companion (abstract) → CoderFriend, AssistantFriend, BaristaFriend          [Observer-like]
Combatant (abstract)  #hp, takeDamage()           [Encapsulation]
 ├─ Player (Deck, ComboTracker)
 └─ Enemy (abstract) → SyntaxBug, GhostTeammate, DeadlineDemon, FinalExam
Intent (abstract) → AttackIntent, BlockIntent, DrainIntent   [Strategy]
Role (abstract) → Developer, Security, Leader, NightOwl, Researcher
MapGenerator (abstract) → Maze, Rooms, Hall, Ring            [Strategy]
MapEntity (abstract) → EnemyGroup, Locker, CoffeeMachine
Deck · ComboTracker · Combat · DungeonMap · Run · Profile
EventBus  Combat/Run emit() → UI + RunStats        [Observer]`;

function Help({ close }: { close: () => void }) {
  return (
    <Modal label="ข้อมูล" onClose={close}>
      <h2>ข้อมูล</h2>
      <ul className="rules">
        <li><kbd>W</kbd> <kbd>S</kbd> เดินหน้าและถอย <kbd>Q</kbd> <kbd>E</kbd> หันซ้ายและขวา</li>
        <li><kbd>1</kbd>–<kbd>9</kbd> เล่นการ์ด <kbd>Tab</kbd> เปลี่ยนเป้าหมาย <kbd>Space</kbd> จบเทิร์น</li>
        <li>เล่นการ์ดที่ค่าพลังงานมากกว่าใบก่อนหน้า 1 พอดี เพื่อต่อคอมโบ ผลจะคูณ x2, x3, x4 ตามความยาว</li>
        <li>การ์ด W เติมช่องว่างในคอมโบ การ์ดเพื่อนช่วยทุกครั้งที่เล่นการ์ดสีที่กำหนด</li>
        <li>ล็อกเกอร์สุ่มให้การ์ดฟรี แฮ็ก หรืออัปเกรด (เมื่อมีการ์ดครบ) อัปเกรดใช้พลังงานสูงแต่แรงกว่า</li>
        <li>พลังงานเริ่มที่ 3 เพิ่ม 1 ที่เลเวล 3, 5, 7, 9 และปลดล็อกการ์ดพลังงาน 2, 3, 4, 5 ตามลำดับ</li>
        <li>เมื่อไม่มีการ์ดที่จ่ายพลังงานไหว เทิร์นจะจบเอง</li>
        <li>เลเวลอัปแล้วเลือกการ์ดใหม่ 1 ใบ เหรียญใช้ซื้ออัปเกรดถาวรที่หน้าแรก บันทึกเกมได้ตอนเดินสำรวจ เซฟจะหายเมื่อจบรอบ</li>
        <li>แผนที่: <i className="dot foe-d" />ศัตรู <i className="dot chest-d" />ล็อกเกอร์ <i className="dot fount-d" />ตู้กาแฟ <i className="dot stair-d" />บันได</li>
        <li>ขึ้นให้ถึงชั้น 5 แล้วเอาชนะข้อสอบไฟนอล</li>
      </ul>
      {game.log.length > 0 && <details><summary>บันทึกการเล่น</summary><div className="log">{[...game.log].reverse().map(l => <p key={l.id} className={l.kind}>{l.text}</p>)}</div></details>}
      <details><summary>แผนผังคลาส</summary><pre>{DIAGRAM}</pre></details>
      <button className="pbtn small" onClick={close}>ปิด</button>
    </Modal>
  );
}

/** "ฟัน x3 · ..." from a starter deck. */
const starterList = (cards: Card[]) => [...new Set(cards.map(c => c.name))].map(n => { const k = cards.filter(c => c.name === n).length; return k > 1 ? `${n} x${k}` : n; }).join(' · ');

function Title({ onHelp }: { onHelp: () => void }) {
  const [shop, setShop] = useState(false);
  return (
    <div className="title">
      <LetterGlitch className="rain" glitchColors={['#1f6f63', '#2fa58c', '#ff7a3c', '#ffd75e']} baseColor="#2a8a78" backgroundColor="#0d0e1c" fontFamily="ACS Pixel" fontSize={18}
        baseOpacity={0.6} glitchAmount={0.7} speed={0.8} centerFade={0.5} edgeFade={0} characters="{}[]();=+<>01ABCDEF#!?&|" />
      <div className="title-in">
        <h1><DecryptedText text="ACS Crawlers" animateOn="view" sequential speed={70} characters="{}[]<>/=+#01" className="logo" encryptedClassName="logo enc" /></h1>
        <p>ตึกเรียนตอนตีสาม สำรับหนึ่งสำรับ และไฟนอลที่รออยู่ชั้นบนสุด</p>
        <label className="namebox">ชื่อ <input value={game.name} maxLength={14} placeholder="นักศึกษา" spellCheck={false} autoComplete="off"
          onChange={e => game.rename(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') game.start(); }} /></label>
        <div className="roles" role="radiogroup" aria-label="บทบาท">
          {ROLES.map(r => (
            <button key={r.key} role="radio" aria-checked={r === game.role} className={`role ${r === game.role ? 'on' : ''}`} onClick={() => game.chooseRole(r)}>
              <span className="role-face"><PixelSprite name={r.key} /></span><b>{r.name}</b>
            </button>
          ))}
        </div>
        <div className="role-info"><span><Px name="heart" /> {game.role.maxHp}</span><span>{game.role.text}</span><span className="starter">{starterList(game.role.makeDeck())}</span></div>
        {game.loadError && <p role="alert" className="bad">{game.loadError}</p>}
        <div className="btns"><button className="pbtn cta" autoFocus onClick={game.start}>เข้าตึกเรียน</button>{game.hasSave && <button className="pbtn small" onClick={game.load}>เล่นต่อ</button>}<button className="pbtn small" onClick={() => setShop(true)}>สหกรณ์</button><button className="pbtn small" onClick={onHelp}>วิธีเล่น</button></div>
        {shop && <Shop close={() => setShop(false)} />}
      </div>
    </div>
  );
}

export default function App() {
  const version = useSyncExternalStore(game.subscribe, game.snapshot);
  const [help, setHelp] = useState(false);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (document.querySelector('dialog[open]') || (ev.target as HTMLElement).tagName === 'INPUT' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const onButton = (ev.target as HTMLElement).closest?.('button, summary, [role=button]');
      if (onButton && (ev.key === 'Enter' || ev.key === ' ')) return; // let the focused control act
      const k = ev.code.startsWith('Key') ? ev.code.slice(3) : ev.key; // physical keys, so a Thai layout works too
      const digit = cardShortcut(ev.code);
      if (game.mode === 'explore') {
        if (k === 'W' || k === 'ArrowUp') game.move(1); else if (k === 'S' || k === 'ArrowDown') game.move(-1);
        else if (k === 'Q' || k === 'ArrowLeft') game.turn(-1); else if (k === 'E' || k === 'ArrowRight') game.turn(1); else return;
      } else if (game.mode === 'combat') {
        if (ev.repeat) return;
        if (k === ' ' || k === 'Enter') game.endTurn(); else if (digit >= 0) game.play(digit);
        else if (k === 'Tab' && !onButton && (game.run.combat?.livingEnemies.length ?? 0) > 1) game.cycleTarget(); else return;
      } else return;
      ev.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!game.shake || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stage.current?.animate([{ transform: 'none' }, { transform: 'translate(-9px,3px)' }, { transform: 'translate(6px,-3px)' }, { transform: 'translate(-3px,3px)' }, { transform: 'none' }], { duration: 260, easing: 'steps(6)' });
  }, [game.shake]);

  if (game.mode === 'title') return (
    <ClickSpark sparkColor={SPARKS} sparkCount={10}><Title onHelp={() => setHelp(true)} />{help && <Help close={() => setHelp(false)} />}</ClickSpark>
  );
  const hpLow = game.stat(game.run.player).hp <= game.run.player.maxHp * 0.3, fight = game.mode === 'combat' && game.run.combat;
  return (
    <ClickSpark sparkColor={SPARKS} sparkCount={8} sparkRadius={22}>
      <main className="game">
        <div className={`stage ${hpLow ? 'low' : ''}`} ref={stage}>
          <Dungeon game={game} />
          <div className="corner">
            <button className="pbtn icon" disabled={game.mode !== 'explore'} title={game.mode === 'explore' ? 'บันทึกเกม' : 'บันทึกได้ตอนเดินสำรวจ'} aria-label="บันทึกเกม" onClick={e => { blurMouse(e); game.save(); }}><Px name="disk" /></button>
            <button className="pbtn icon" title="ข้อมูล" aria-label="ข้อมูล" onClick={e => { blurMouse(e); setHelp(true); }}><Px name="info" /></button>
          </div>
          {fight && <Plates />}
          {game.shake > 0 && <i key={`h${game.shake}`} className="flash red" />}
          {game.healFlash > 0 && <i key={`g${game.healFlash}`} className="flash green" />}
          {game.banner && <div key={game.banner.id} className="banner"><span>{game.banner.text}</span></div>}
          {fight && game.call && <div key={game.call.id} className={`call ${game.call.kind}`} role="status">{game.call.text}</div>}
          {game.toast && <div key={game.toast.id} className="toast" role="status">{game.toast.text}</div>}
        </div>
        <Dock version={version} />
        {fight && game.flying && <div key={game.flying.id} className="flying" aria-hidden="true"><div className={`card ${game.flying.card.type}`}><CardFace card={game.flying.card} inCombat={false} /></div></div>}
      </main>
      {game.mode === 'reward' && <Reward key={game.run.player.pendingPicks} />}
      {game.mode === 'hack' && <HackPicker />}
      {game.mode === 'gift' && <Gift />}
      {game.mode === 'upgrade' && <Upgrade />}
      {(game.mode === 'won' || game.mode === 'lost') && <Ending />}
      {help && <Help close={() => setHelp(false)} />}
    </ClickSpark>
  );
}
