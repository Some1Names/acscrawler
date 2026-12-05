export class Hack { key: 'power' | 'guard' | 'draw' | 'mana'; name: string; text: string; scale(): number }
export class Card { key?: string; hack: Hack | null; wild: boolean; rare: boolean; evolved: boolean; name: string; cost: number; type: 'attack' | 'block' | 'heal' | 'utility' | 'wild' | 'friend'; target: string; text: string; get needsTarget(): boolean }
export class AttackCard extends Card { dmg: number; all: boolean; pierce: boolean; damageFor(e: Enemy): number }
export class ExecuteCard extends AttackCard {}
export class RecklessCard extends AttackCard { selfCost: number }
export class BlockCard extends Card { v: number }
export class HealCard extends Card { v: number }
export class DrawCard extends Card { n: number }
export class ManaCard extends Card { n: number }
export class BuffCard extends Card { pct: number }
export class LifestealCard extends AttackCard { private l }
export class MultiHitCard extends AttackCard { hits: number }
export class HybridCard extends AttackCard { guard: number }
export class RecursionCard extends AttackCard { per: number }
export class StatusCard extends Card { status: 'weak' | 'vuln'; turns: number; all: boolean }
export class CardLibrary { static unlockLevel(cost: number): number }
export class WildCard extends Card { private w }
export class CompanionCard extends Card { private f }
export class Companion { name: string; trigger: Card['type'] }
export class Profile {
  static UPGRADES: Record<'hp' | 'power' | 'gold', { name: string; text: string }>; static MAX: number;
  constructor(data?: unknown); get coins(): number; level(k: string): number; cost(k: string): number; canBuy(k: string): boolean; buy(k: string): boolean; earn(n: number): void; refund(): void;
}
export interface Evolution {
  base: Card; item: Card; result: Card;
  hasBase: boolean; hasItem: boolean; hasMana: boolean; baseBlocked: boolean; ready: boolean;
}
export class Role { key: string; name: string; text: string; maxHp: number; starter: string[]; makeDeck(): Card[] }
export const ROLES: Role[];
export const LEVELS: { name: string }[];
export class Deck { get cards(): Card[]; get summary(): { card: Card; count: number }[]; get hand(): Card[]; get drawCount(): number; get discardCount(): number; get size(): number }
export class ComboTracker { get level(): number; get chain(): (number | 'W')[]; get multiplier(): number; get nextCost(): number | null }
export class Combatant { name: string; maxHp: number; block: number; weak: number; vuln: number; get hp(): number; get alive(): boolean }
export class Player extends Combatant { role: Role; level: number; xp: number; get xpToNext(): number; pendingPicks: number; coins: number; power: number; get maxMana(): number; mana: number; combo: ComboTracker; deck: Deck }
export class Intent { label: string; value: number }
export class AttackIntent extends Intent { private a }
export class BlockIntent extends Intent { private b }
export class DrainIntent extends Intent { private c }
export class Enemy extends Combatant { intent: Intent | null }
export class SyntaxBug extends Enemy { private a }
export class GhostTeammate extends Enemy { private b }
export class DeadlineDemon extends Enemy { private c }
export class FinalExam extends Enemy { private d }
export class Combat { companions: Companion[]; buff: number; multFor(card: Card, comboMult: number): number; turn: number; enemies: Enemy[]; get livingEnemies(): Enemy[]; result: 'won' | 'lost' | null }
export class MapEntity { icon: string }
export class EnemyGroup extends MapEntity { enemies: Enemy[] }
export class Locker extends MapEntity { private a }
export class CoffeeMachine extends MapEntity { private b }
export class DungeonMap {
  static DIRS: [number, number][];
  w: number; h: number; floor: number; layout: string; exit: { x: number; y: number }; seen: Set<string>; entities: Map<string, MapEntity>;
  isWall(x: number, y: number): boolean; key(x: number, y: number): string;
  entityAt(x: number, y: number): MapEntity | null; markSeen(x: number, y: number): void;
}
export type Mode = 'explore' | 'combat' | 'reward' | 'hack' | 'gift' | 'upgrade' | 'won' | 'lost';
export interface GameEvent {
  type: string; floor?: number; turn?: number; card?: Card; hit?: boolean; mult?: number; enemy?: Enemy; target?: Combatant; companion?: Companion; status?: 'weak' | 'vuln';
  source?: unknown; amount?: number; absorbed?: number;
}
export class RunStats {
  get highestCombo(): number;
  get fightsWon(): number;
  get upgrades(): number;
  get partial(): boolean;
}
export class Run {
  constructor(o?: { profile?: Profile | null; role?: Role });
  hackChoices: Hack[]; get socketable(): Card[]; chosenHack: Hack | null; gift: Card | null; upgradeIndex: number | null; chooseHack(i: number): void; applyHack(c: Card): void; skipHack(): void; takeGift(t: boolean): void; takeUpgrade(t: boolean): void; get evolutions(): Evolution[];
  static MAX_FLOOR: number; static fromJSON(data: unknown): Run; toJSON(): unknown; get canSave(): boolean;
  player: Player; readonly stats: RunStats; floor: number; dir: number; x: number; y: number; mode: Mode; combat: Combat | null; map: DungeonMap;
  rewardChoices: Card[]; rewardSource: string | null;
  on(fn: (e: GameEvent) => void): void; turn(d: number): void; move(s: number): boolean;
  playCard(i: number, t: Enemy | null): void; endTurn(): void; pickReward(i: number | null): void;
}
