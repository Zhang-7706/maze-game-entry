# Lantern Labyrinth — maze-game-entry

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Zhang-7706/maze-game-entry/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Zhang-7706/maze-game-entry/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Five lantern-lit mazes that grow larger, darker and better guarded. Your
lantern reveals the corridors around you and fills in the explorer's map as
you go; the glowing exit door is marked on that map from the start, but from
level 2 it stays locked until you fetch the golden key hidden somewhere in
the dark. Gems reward detours into dead ends, red-eyed sentries patrol and
chase — each touch snuffs one of your three lanterns and adds 10 seconds —
and every run is timed and step-counted, with par-time bonuses for fast,
efficient routes.

## How to play

Serve the `game/` folder with any static server and open it in desktop
Chrome (it plays fully offline, no network requests):

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080
```

- **WASD / arrow keys** — walk the corridors
- **Mouse click** — pathfind to any corridor cell (gold dots show the route)
- **P / Esc** — pause, **R** — restart the level, **M** — mute

Mazes are procedurally generated from a seed (recursive backtracker, braided
for loops), so `?seed=N` replays a known labyrinth. All art is drawn on
canvas and every sound is synthesized with WebAudio — no external assets.

## Scoring

| Event | Points |
| --- | --- |
| Gem | +100 |
| Golden key | +150 |
| Level clear | +500, plus 10 per second under par, plus 50 per lantern left |
| Sentry touch | −1 lantern, +10 seconds on the clock |

## Layout

- `game/index.html` — page, HUD, explorer's map panel and overlay screens
- `game/src/maze.js` — seeded generation, level table, BFS pathfinding
- `game/src/render.js` — board, lantern fog-of-war, minimap, particles
- `game/src/game.js` — state, input, sentries, scoring, screenshot staging
- `game/src/audio.js` — WebAudio synth for steps, gems, key, sentries, fanfares
- `screenshots/` — real browser renders (`1-start`, `2-play`, `3-end`)
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes
  `dossier.json` via the kit's `vendor/makefun-game.ts`

## Hand in / verify locally

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Node 22 or later, standard library only.

---

<sub>Entered on [make.fun](https://make.fun/?ref=402wyrbd&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
