# ACS Crawlers — OOP course project

Deck-building dungeon crawler (Vampire Crawlers-style mechanics, original university theme/assets) for a university OOP course (CSS233-era coursework, KMUTT). The owner uses Next.js + TypeScript day to day and replies in Thai/English.

## Files
- `logic.js` — all domain logic, no DOM. Classes: Card (abstract) → AttackCard/ExecuteCard/RecklessCard/BlockCard/HealCard/DrawCard/ManaCard; Combatant → Player/Enemy (SyntaxBug, GhostTeammate, DeadlineDemon, FinalExam); Intent (Strategy); MapEntity (EnemyGroup/Locker/CoffeeMachine); Deck, ComboTracker, Combat, DungeonMap, Run; EventBus (Observer).
- `test.js` — `node test.js`: abstract-class checks, combo rules, deck conservation, map connectivity, and 300-game bot simulation (random vs. smart).
- `logic.d.ts` — types for logic.js (keep in sync).
- `src/` — React + TypeScript UI. `game.ts` replays domain events as timed steps; `Dungeon.tsx` is the canvas corridor renderer; `art.ts` holds the SVG art; `reactbits/` is unmodified React Bits source.
- `src/pixel.tsx` turns the SVG art into pixel art; `src/fonts/` is a pixel font made from Kanit (SIL OFL) by `tools/pixelfont.py`. Thai uses one weight because bold vowels merge.
- `legacy/` — the original plain-HTML UI.
- `dist/index.html` — built single-file game; opens by double-click.

## Build / run
```
npm install
npm run dev      # development server
npm test         # domain tests
npm run build    # dist/index.html
```
`vite.config.mts` turns the `module.exports` block of logic.js into ES exports; keep that block at the end of the file.

## Game rules (own theme, cards, recipes and numbers; genre-style mechanics)
- Hand 5. Max mana 3, +1 at levels 3/5/7/9. Cost 0–1 cards always available; cost 2/3/4/5 unlock at level 3/5/7/9 (CardLibrary.unlockLevel). Starter decks come from Role (5 roles, cost ≤ 1), each with its own HP and passive.
- Combo: cost == previous cost + 1; multiplier = chain length. Wild cards fill a step, cost 0, add no multiplier, rare (CardLibrary.WEIGHTS).
- XP = enemy max HP, next level at 20 + 15 × level; each level = pick 1 of 3 cards.
- Locker = random free card / hack / upgrade. Upgrade needs both cards, an empty hack slot on the base and max mana ≥ its cost (3–5). Hacks: choose 1 of 3, locked, then choose the card. There is no lab.
- weak = deals 40% less, vuln = takes 50% more; both tick down after the enemy acts. Enemies scale per floor (Enemy.HP_STEP / MIGHT_STEP).
- Companions trigger on a card colour. Coins bank when a run ends (Profile) and the save is deleted. Save version 4, explore mode only.
- UI ends the turn when no card is affordable.
- 5 floors (LEVELS: name, generators, enemy pool); each picks a MapGenerator (Maze/Rooms/Hall/Ring). Boss (FinalExam) on the floor-5 exit. +4 HP after fights, +10 on climbing, coffee machine +20.
- Balance (bot sim): `node test.js` prints random/smart win rates and the smart bot per role.

## Suggested next steps
1. Port `logic.js` to TypeScript (real `interface`s, `abstract class`, `private`), keep UI separate; optionally a Next.js app.
2. Add UML class diagram for the report/presentation.
3. More cards/enemies, card gems, mana carry-over, persistent meta-progression.
