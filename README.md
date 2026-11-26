# Sky Courier — Ridge Runner

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/xarfhltemberang/flight-game-20261126/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/xarfhltemberang/flight-game-20261126/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

A make.fun `best-flight-game-20261126-0057` bounty entry: a complete,
original HTML5 flight game that runs offline in a desktop browser from its
own static files — no library, no network request, vanilla JS + canvas.

## The game

Fly the mail plane out of Ridgefield Airfield on a sunset sortie over a
procedural valley, in chase view behind the courier with the instruments
lit: airspeed and altitude dials, an attitude ball, a compass tape, fuel,
damage and throttle.

Three legs, one flight:

1. **Ring Run** — thread 6 sky rings up the valley (100 pts each).
2. **Coast Courier** — five low rings out over the bay; stay under 90 m for a
   +50 low-pass bonus on each.
3. **Home Run** — bring her down on runway 27, slow and gentle. A good
   landing pays +500 plus a fuel bonus; a hard, fast or crooked one folds
   the gear.

Fuel burns with throttle, ridges graze damage, and a stall sinks the plane,
so every sortie is a set of decisions: throttle hard and arrive dry, or
nurse the tank and risk the ridges.

## Controls

- **← →** or **A/D** — bank · **↑ ↓** — pitch (sticky trim: tap to set it)
- **W/S** or **Shift/Ctrl** — throttle · drag the mouse to steer
- **P** — pause · **M** — mute · **Enter** — start / fly again

## Play it

Serve `game/` with any static server and open `game/index.html`, or run
`node serve.ts` if present. Screenshots in `screenshots/` are real renders
of the game's own code, staged with `?shot=title|flight|rings|landing`.

## Files

- `game/index.html` + `game/src/` — the game: `main.js` (loop and modes),
  `terrain.js` (seeded valley, runway, trees), `plane.js` (flight model and
  the courier), `missions.js` (three legs, rings, scoring, landing and
  crash rules), `render.js` (chase camera, sky, clouds, rings),
  `hud.js` (instruments and screens), `audio.js` (synthesised engine and
  chimes — no audio files), `input.js`, `util.js`, `shots.js`
  (deterministic screenshot scenes).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored library.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.
- `screenshots/` — 4 renders of the game (cover first).

## License

MIT — see `LICENSE`.
