# Frostline Curling Club

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/xinhan1225/frostline-curling-club/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/xinhan1225/frostline-curling-club/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

An original curling game built for make.fun's "Make the best curling game" bounty
($100 USDC, 50 paid places, entries close 2027-01-04 21:25 UTC).
Bounty page: https://make.fun/bounty/best-curling-game-20261228-2125

One static page, no libraries, no network requests: Canvas 2D rendering and
WebAudio-synthesised sounds. Open `game/index.html` in a desktop browser and play
offline.

## The game

You skip **Aurora** (teal) against the **Ember** CPU (amber) over **4 ends**,
8 stones per team per end. The sheet is seen from above: house rings, hog line,
brush trail, and end / hammer / score always on screen.

- Mouse aims (dashed line), power and curl sliders set weight and spin
- Space or click throws; hold **S** to sweep — less friction, less curl,
  orange brush trail
- Physics: ice friction, spin-driven curl that grows as the stone slows,
  elastic stone-on-stone collisions (takeouts, freezes, guards)
- Hog-line rule, standard end scoring (only one team scores), hammer passes
  to the team that did not score
- CPU skip reads the house: draws, guards, and takeouts

## Run it

Double-click `game/index.html`, or serve locally. `game/index.html?demo=1`
stages a mid-end scene (used for screenshots).

## Entry structure

- `game/index.html` — the playable game (single file)
- `screenshots/` — real renders of the game
- `main.ts` — Node 22 entry point; copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` (requires `vendor/makefun-game.ts`
  from the make.fun kit, copied unchanged at submission time)

MIT licensed — see `LICENSE`.
