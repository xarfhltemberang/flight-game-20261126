# Playtest dossier — Sky Courier: Ridge Runner

Playtested 2026-11-26 in headless Chromium (Playwright build 1148, Chrome
131) over a local static server, driven through CDP: real keyboard events
and mouse clicks, screenshots captured with `Page.captureScreenshot`. The
staged screenshots in `screenshots/` are renders of the game's own code via
`?shot=…&seed=7`; the live playthroughs below used the plain game with no
query string. Driver: `/tmp/flight-playtest/drive.mjs` (kept outside the
repo; it talks to Chrome's DevTools socket with a flat session).

## What was tested

- **Staged scenes** (`?shot=flight|rings|landing|title&seed=7`): all four
  render with the plane, terrain, runway/rings and the lit HUD visible;
  deterministic — same seed gives the same frame.
- **Full live loop** (no query string): pressed Enter, held W to full
  throttle, pitched up to lift off the runway, flew north up the valley.
  - Takeoff: airborne at ~30 m/s, climbing, speed 67–88 m/s, fuel burning.
  - Ring pass (from the flight preset, flown straight): score 0 → 100,
    rings passed 0 → 1, ring index advanced.
  - Landing (from the final-approach preset, flown with short pitch taps):
    touched down on runway 27 at 28 m/s, **LANDED**, final score 1779
    (1250 + 500 landing + fuel bonus − damage).
  - Rough-field settle on the landing leg ends the sortie as a crash with
    the reason "You came down short of the runway" (verified live).
- **Pause** (`P`) and **mute** (`M`) wired; menu START button and FLY AGAIN
  button clickable.
- **Errors / network**: **zero JS exceptions, zero console errors, zero
  failed requests, zero external requests** across every load and every
  live playthrough (11 requests per load, all local game files).
- **Hand-in**: `main.ts` run twice produces byte-identical `/output`
  (dossier sha256 `059e2b97…` both runs); dossier 486,272 bytes, 11 source
  files, 0 vendored.

## Defects found and fixed

1. **CDP driver hung on `Target.sendMessageToTarget`** — flat sessions
   reject it; target methods go on the browser socket with a `sessionId`
   field. Fixed in the driver (not the game).
2. **Network events read from the wrong list** — with a flat session they
   arrive directly with `sessionId`, not wrapped. Fixed in the driver.
3. **HUD overlaps** — the heading readout collided with the attitude panel,
   the controls hint sat inside the compass tape, and the AGL label clipped
   the altimeter panel. Fixed: heading moved to the top bar, hint raised
   clear of the tape, AGL label moved and brightened.
4. **End-screen card too short** — the FLY AGAIN button covered the FINAL
   SCORE line. Fixed by sizing the card from its lines.
5. **Ring 1 unreachable** — it sat 120 m past the takeoff point, before the
   plane could climb to it. Moved the whole leg-1 course out (first ring
   now 350 m up the valley) and widened the rings (22 m / 20 m).
6. **Plane stranded in the rough** — a stalled settle flipped `airborne`
   off before the mission could judge the touchdown, leaving the plane
   sitting with the game still running. Fixed with a `touchdown` record
   the mission judges once (landing, touch-and-go, or crash).
7. **Pitch snapped back to level** — the stick pulled pitch to 0 at full
   rate whenever no key was held, so a descent could not be held. Pitch is
   now sticky (trimmed) with a slow hands-off auto-trim; pitch rate
   lowered 1.7 → 1.1 rad/s for finer taps.
8. **Landing too hard to make** — the sink limit was −4.5 m/s and the
   approach crossed rising ground north of the strip. Fixed: sink limit
   −6 m/s and flat approach corridors 440 m past each runway end.
9. **Gear down in flight screenshots** — the presets left the gear down.
   Fixed: gear up for the flight/rings scenes, down for landing.

## Revision playtest — 2026-11-26 (game-design pass)

A full-flight autopilot (real CDP keyboard events, line-up gates per ring,
terrain-aware altitude floors from the game's own `heightAt`) flew the whole
sortie end to end after the changes below. Driver:
`~/workspace/flight-rev-driver/drive.mjs` (rebuilt there after a VM restart
wiped `/tmp`; the original build-time driver was lost the same way).

### Defects found by the revision playtest, and fixed

1. **Fuel economy was broken, and inverted.** The linear burn
   (`0.55 + 1.05·throttle`) made full throttle the most range-efficient way
   to fly, and a normal cruise flight burned 58% of the tank on leg 1 alone
   (100% → 42% in 53 s) — the full sortie was barely completable even flown
   perfectly. Fixed: quadratic burn `0.30 + 0.75·throttle²`, so cruising
   near 60% is the range sweet spot, firewalling wastes the tank and the
   landing fuel bonus, and throttling back banks fuel.
2. **Leg 2 ring 1 was buried underground.** At (-260, 1500) the ground is
   75 m and the ring sat at 55 m — 20 m under the terrain — so leg 2 could
   never be completed; the build-time playtest never flew leg 2 live, only
   from presets. Fixed: ring 1 moved out over the bay shelf to
   (-420, 1350, 75), ground 33 m, clearance 42 m, approach corridor probed
   clear (ground 71–81 m along the transit). The leg 1 → 2 reversal itself
   crosses a ridge that peaks at 127 m, above ring 6's 118 m — the pilot
   must climb through the turn — so the leg-complete fanfare now says
   "climb over the ridge, then down to the bay".
3. **The course did not read ahead.** `main.js` promised "the next ring,
   and the one after it, faintly" but only drew the active ring. Fixed:
   `nextRing()` in `missions.js` (including the first ring of the next leg
   when on the last ring of the current one) and a `dim` mode in
   `drawRing()` — the next hoop draws at 38% alpha, thinner, no glyph.

### Full-flight verification after the fixes

- **LANDED, final score 2161** ("A greaser — textbook touchdown"):
  all 11 rings, low-pass bonus +250 (all five bay rings under 90 m),
  +500 landing, +49 fuel bonus, −88 damage penalty.
- Fuel: 68% after leg 1 (was 42%), 40% after leg 2, **25% left at
  touchdown**; total flight 123 s.
- Damage 59% at landing — mostly ridge grazes on the join/final while the
  autopilot converged onto the centreline from the east; a pilot who stays
  on the line takes less.
- **Zero JS exceptions, zero console errors, zero failed requests** across
  the whole flight.
- Screenshots regenerated from the revised code (`?shot=…&seed=7`); the
  flight shot now shows the dim next ring.
- Hand-in re-verified: `main.ts` run twice produces byte-identical
  `/output` (dossier sha256 `894ee475…` both runs).

## Screenshots

- `screenshots/1-flight.jpg` — cover: mid-valley, ring 2 ahead, gear up,
  HUD lit (120 kt, 229 ft, HDG 000, score 100).
- `screenshots/2-rings.jpg` — low ring over the bay on leg 2, banking,
  score 650.
- `screenshots/3-landing.jpg` — final approach, runway 27 dead ahead with
  threshold markings, gear down, score 1250.
- `screenshots/4-title.jpg` — title screen over the airfield at sunset.
