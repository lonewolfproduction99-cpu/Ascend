# Ascend: notes for Claude sessions

Ascend is a portrait mobile game made with GDevelop 5. You build a contraption of pieces (ramps, jump pads, bumpers, boosters, fans, cannons) in a tower, launch a ball and watch the contraption fling it upward. The runs are **watch only**: there is no input during a run.

- **Pay:** height, plus a chain bonus for pieces that fire in quick succession.
- **Spending:** money buys pieces, upgrades and more floors (rows to build in).
- **Prototype:** the first prototype was a plain web page (Contraption Climb). This repo is the GDevelop version, made by the same owner as Retro Knight (`lonewolfproduction99-cpu/RetroKnight`), and it follows the same pipeline.

## Done (v0.1)

- **Loop:** build → run → result → build, and a shop. Placeholder art; the name is final.
- **Once per run:** every piece except the ramp fires once per run (fans run until their fuel is spent). This rule stops endless loops and makes it a Rube Goldberg puzzle.
- **Last run:** the last run's path is drawn dotted while building.
- **Gold bonus pad:** a gold pad sits on the ground in one column (`profile.bonusCol`). If the ball hits the ground there, the run pays `Balance.BonusPadMultiplier` (×2).
  - The column is rolled with `A.Eco.rollBonus` after every run, never the same twice in a row.
  - It is random only between runs. During a build and its run it stays put, so the physics stays deterministic. `A.Sim` takes it as `bonusCol`, and `result.bonus` / `landX` record the landing.
- **When a run ends:** only when the ball hits the ground, or sits still on a piece for `RestTime` (it must be touching something: `contactT`).
  - Slow or stalled in mid-air never ends a run; the owner asked for this.
  - `MaxRunTime` (60 s) is only a safety net.
  - `tools/sim/run.js` checks 1500 random tracks for this.
- **Stars:** `Balance.StarCount` stars float in random owned cells (`profile.starPos`), new ones after every run.
  - They are visible while building, and the ball collects one by passing within `StarRadius`.
  - Each pays `StarPay` (included in what the bonus pad doubles) and adds to `profile.starTotal`, the currency meant for ball skins.
  - `A.Sim` takes them as world positions (`A.Eco.starWorld`). They never change the flight.
- **Missions (Goals button):** `src/06_missions.js` keeps `Missions.Active` goals.
  - Each goal is made from `Missions.Types`: height, chain, stars, bonus, fired, total (adds up over runs), and few (height with ≤ k pieces).
  - Targets and rewards grow with `profile.missionLevel`.
  - A finished goal pays money plus stars (not doubled by the bonus pad) and is replaced by another type. Players can swap a goal for `SwapBase + SwapPerLevel × level`.
  - The font has no ★ or →: draw stars with `ui.star()` and write "stars" in text.
- **Ball skins and trails (Shop, "Balls & trails" tab):** `src/07_skins.js`, data `Skins.Balls` / `Skins.Trails`. Looks only: the physics never reads them.
  - An item with `Price` is bought with stars; one with `Unlock {Type, Value, Text}` (Type best / chain / goals / runs) is earned and unlocked by `A.Skins.checkUnlocks` in `payRun` (`pay.unlocked`, shown on the results sheet). Free items have neither.
  - Saved as `profile.skins` (`"ball:<id>"`), `profile.ball`, `profile.trail`; `A.Skins.fix` repairs saves.
  - The **Ball** object has one animation per ball id (`ball_<id>.png`, built from the data). The ball rolls with its speed.
  - Trails are code-drawn by `A.Trails.draw(paint, style, pts, w, t)`, used both in flight and on the shop cards. Keep them readable against the light sky.
  - `ui.sprite(obj, anim, x, y, scale, angle)` shows sprites on the UI layer (pooled); `ui.area(tag, ...)` is a tap area that draws nothing.
- **Tests:** `smoke` and `skins` scenarios plus `tools/sim/run.js` checks.

## Architecture

- **The project is generated:** `game/Ascend.json` is built by `python3 tools/build_project.py` from:
  - `data/game_data.json` (every top-level table becomes a global variable);
  - `src/*.js` (the external events `Systems`, one JS block per file, in file-name order, namespace `gdjs.Ascend`);
  - `game/assets/`.
- **Editor work:** `MyEvents` belongs to the owner and is kept on rebuild. `tools/sync_from_gdevelop.py` copies editor edits back. The build refuses to overwrite unsynced edits (`game/.build_stamp.json`).
- **One scene, `Game`:**
  - Layers are `Sky` (gradient painter, screen coordinates), `""` (world: painter plus sprites) and `UI`.
  - `A.Game` (`src/05_game.js`) has modes `build` / `run` / `result` / `shop` / `goals`.
- **Physics: `src/02_sim.js` (`A.Sim`)**
  - It is deterministic: fixed step `1/StepsPerSecond`, no randomness. The same track always gives the same flight. Keep it that way.
  - It uses no GDevelop API, so `node tools/sim/run.js` runs it in Node. Run it after changing physics or numbers.
  - The world is y-up, 50 units per cell, 7 columns. Rows start at `Balance.Base`. The launcher sits below row 0.
  - Angles are degrees from straight up, clockwise (`A.util.dir`). The ramp is the exception: its value is a slope, positive rising to the right.
- **View: `src/03_view.js`**
  - Scene units are world × 2 (`K`), so sprites are drawn at 2×. Scene y = −world y × K.
  - The layer camera is zoomed so the tower fills the screen width. `game.cam` is the world height at the bottom of the view, just above the tray (`A.Layout.TRAY`).
  - Use `view.toScreen` / `toWorld` for every mapping.
- **UI: `src/04_ui.js`** is immediate mode.
  - Shape painters draw it every frame, with a pool of `UiText` objects.
  - `ui.button(tag, ...)` registers tap areas; taps match the previous frame's areas.
  - `ui.sheet()` starts the modal level: shop and results cover the base level and take every tap.
  - Tests find buttons with `ui.findHit(tag)`.
- **Save: `src/01_save.js`**
  - `A.Save.profile` is the single source of truth, stored in localStorage `ascend.save` and mirrored to `.bak`.
  - `A.Save.upgrade()` fills in fields older saves lack, so saves keep loading as the game grows.
  - `A.Eco` handles prices, buying and run pay.
- **Input:** `A.Input` is in `src/00_core.js`. It drops ghost taps (the imitation mouse click phones send after a touch, a repeat tap within `GhostTapMs`) and detects drags (`DragStart` px). A drag never places pieces.

## Toolchain (same as Retro Knight, verified in the cloud container)

- **GDevelop CLI export:** download `GDevelop-5-5.6.285-linux.zip` from `https://github.com/4ian/GDevelop/releases/download/v5.6.285/` with plain curl (the gh API is not available for that repo), unzip it, then run `tools/export.sh <dir> docs`. It needs `xvfb-run`.
- **Play-tests:** `node tools/test/play.js docs <out> smoke`.
  - Always run `python3 tools/build_project.py` and re-export first: the build embeds `src/`.
  - Taps and drags go through CDP touch events, and taps are confirmed through `A.tapCount`.
  - Harmless warnings, already filtered: `Unable to find texture for resource ""`, the swiftshader `GL Driver Message`, and sometimes `409` (GDevelop analytics).
- **Placeholder art:** `python3 tools/make_placeholder_art.py` (Pillow). It never overwrites a file whose `art/asset_sources.json` entry is not `placeholder`.
- **Play-test link:** `python3 tools/publish/make_link_build.py <dir>`, then publish every file in `<dir>/build` (`index.html` is the page). The current link is https://claude.ai/artifact/ESPEqbcg69ZTNamoYCEg65 (private to the owner unless shared).

## Asset rule (same as Retro Knight)

- **No generative AI** in anything players see or hear. Code is fine.
- **Code-drawn placeholders** are allowed while marked `placeholder` in `art/asset_sources.json`, and the game says "placeholder art".
- **Third-party assets:** only CC0, CC-BY, OFL or a commercial-OK licence. Keep the licence in `art/third_party/<pack>/`. The font is Fredoka (OFL).

## Next ideas (not built)

- **Moving pieces:** seesaw, dominoes, swinging hammer.
- **Pieces:** portals and magnets.
- **Biomes:** new biomes with different gravity.
- **Social:** ghost replay of the best run, and track codes to share.
- **Platform:** Playgama Bridge (copy `src/13_platform.js` from Retro Knight) and sound.

## Conventions

- Commit messages end with the Co-Authored-By / Claude-Session lines.
- Never claim an untested feature works.
