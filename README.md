# Ascend

A portrait mobile game made with GDevelop 5. Build a contraption, launch the ball, watch it climb.

1. **Build:** place jump pads, ramps, bumpers, boosters, fans and cannons in the floors of your tower. Tap a placed piece to turn it, and tap the launcher to aim it. The dotted line shows where the ball went last time.
2. **Run:** watch only. Each piece fires once per run, so the ball climbs only as high as your chain of pieces carries it.
3. **Earn:** you are paid for height, plus a chain bonus when pieces fire one after another.
4. **Upgrade:** buy more pieces, stronger pieces and more floors, then build further.

The art is placeholder for now.

## Working on it

| What | Where |
|---|---|
| Numbers: pieces, prices, upgrades, physics | `data/game_data.json` (global variables in GDevelop) |
| Game code | `src/*.js` (external events "Systems" in GDevelop) |
| Your own GDevelop events | external events "MyEvents" (kept on rebuild) |
| The GDevelop project | `game/Ascend.json` (generated) |
| Sprites and font | `game/assets/` |

```
python3 tools/build_project.py        # data + src -> game/Ascend.json
node tools/sim/run.js                 # physics checks (no browser)
tools/export.sh <GDevelop app dir> docs
node tools/test/play.js docs test-out smoke
```

See [EDITING.md](EDITING.md) for editing in GDevelop and [CLAUDE.md](CLAUDE.md) for the architecture.
