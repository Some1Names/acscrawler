# Crypt Deck visual redesign (approved 2026-11-24)

- **Goal:** a better-looking game UI using React Bits; domain rules, classes and `test.js` unchanged.
- **Approaches:** Vite + React + TS single-file build (chosen: opens by double-click, real React Bits); Next.js (unneeded server); imitating effects in plain HTML (not React Bits).
- **Look:** torchlit crypt, charcoal stone / ember / bone, original SVG art, Thai copy.
- **React Bits:** BlurText, LightRays, SpotlightCard, TiltedCard, CountUp, StarBorder, ClickSpark.
- **Custom:** textured corridor renderer, sequenced combat animation, combo-aware card values, mobile and reduced-motion support.
- **Non-goals:** balance changes, porting `logic.js`, fixing the carried-over-hand behaviour.
- **Checks:** `npm test`, `npm run build`, browser play-through.

## Update 2026-11-24: ACS Crawlers
The user asked for a university theme under the name ACS Crawlers, and for the carried-over-hand bug to be fixed. Look is now a campus building at night (chalkboard, notebook-paper cards). Domain classes and names were re-themed; the hand is discarded when a fight ends, with a test.
