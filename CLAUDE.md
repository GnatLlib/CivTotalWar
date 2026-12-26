# Hexarch

A turn-based hex campaign whose army clashes become real-time 3D battles. TypeScript, Three.js and Vite;
no art or audio files, everything is generated in code.

## Commands

- `npm run dev`: the game, on port 5173 (or `PORT`)
- `npm run check`: everything GitHub checks (format, types, tests, build). Run it before calling work done.
- `npm run format`: fix formatting
- `npx vitest run tests/duels.test.ts`: one test file

A worktree under `.claude/worktrees` borrows the main folder's `node_modules`. Run `npm ci` in it only before
changing dependencies, or if a package is missing. Each worktree gets its own port, and browser saves are kept
per port.

## Layout

| Lane     | Folder                                     | What                                                                  |
| -------- | ------------------------------------------ | --------------------------------------------------------------------- |
| Campaign | `src/campaign/rules/`                      | Rules by topic, re-exported by `rules.ts`                             |
|          | `src/campaign/{ai,turn,mapgen}.ts`         | Rival nations, turn order, map generation                             |
|          | `src/campaign/ui/`                         | One file per panel or dialog; each takes a `CampaignUi`               |
|          | `src/campaign/{screen,view}.ts`            | Input, orders and turn loop; the 3D map                               |
| Battle   | `src/battle/{sim,ai,field}.ts`             | Simulation (fixed 20 Hz), general AI, terrain and walls               |
|          | `src/battle/{screen,view}.ts`              | Input and HUD; 3D rendering                                           |
| Look     | `src/gfx/`, `src/audio.ts`                 | Soldier figures, geometry, camera; synthesised sound                  |
| Shared   | `src/data/`, `src/ui/`, `src/main.ts`      | Unit, tech, building and nation tables; DOM helpers and menus; wiring |
|          | `src/battle/types.ts`, `campaign/types.ts` | The contracts between lanes                                           |

Each nation's regiments, equipment and banners are one file in `src/data/armies/`. Strength, cost and upkeep are worked
out from the figures by `src/data/rating.ts`; `tests/armies.test.ts` holds every nation to the bands in `tiers.ts`. After
changing figures or battle rules, `node tools/run.mjs nations 3` plays the nations' ready-made armies against each other.

`src/styles/` has one file per screen, plus `base.css` and `components.css` for shared pieces.

## Rules that keep the code sound

- The campaign and battle layers never import each other's code. They meet only at `src/battle/types.ts`:
  `campaign/encounter.ts` turns an encounter into a `BattleSetup` and applies the `BattleOutcome`. `main.ts`
  connects the two screens.
- Rules, AI and the battle simulation never touch the DOM or Three.js, so tests can run them headless.
- Simulation randomness comes from the seeded `Rng` (`withRng` in the campaign), never `Math.random`. The same
  seed must give the same game.
- `GameState` is saved as JSON. Add new fields as optional and handle them being missing, so old saves load.
  Raise `SAVE_VERSION` only if that is impossible: it discards every existing save.

## Working in parallel

- One session per feature, each in its own worktree and branch. Stay in the files your task names.
- If you need a change to a shared file beyond adding an entry to a table, stop and say so. It should be merged
  first as its own small change, and other branches updated from it.
- Prefer a new file to growing a big one: a new panel in `campaign/ui/`, a new topic in `campaign/rules/`, a new
  test file per feature. `battle/sim.ts` is the largest file, so only one session should edit it at a time.
- Leave unrelated code alone, including its wording and order.
- Combat changes shift the balance tests in `tests/duels.test.ts` and `tests/battle-*.test.ts`. If one fails, fix
  the cause or explain why the expected result should change. Do not loosen it just to pass.
- Before merging, update from `main` and run `npm run check` again. Branches that merge cleanly can still break
  each other's balance.
