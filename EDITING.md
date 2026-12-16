# Editing Ascend in GDevelop

Open `game/Ascend.json` in GDevelop 5.

## Change numbers (no code)

Project manager → **Global variables**:

- **Balance:** physics and economy. Examples: `Gravity`, `ChainWindow` (seconds between pieces that still counts as a chain), `StartRows`, `RowPriceGrowth`, `TestCash`.
- **Launcher:** where the launcher stands, and its aim angles. Degrees from straight up; positive leans right.
- **Pieces:** one entry per piece.
  - `Price` is the first one's price. Each one you own raises the next price by `Balance.PiecePriceGrowth`.
  - `StartOwned` is how many a new player has.
  - `Rotations` lists the angles a tap cycles through. For a ramp each value is a slope, positive rising to the right.
  - `Color` is the swatch in the tray and shop.
- **Upgrades:** `Base + PerLevel × level`. `Format` shows the value, with `{v}` standing for it.
- **Sky:** sky colour by height, as `[metres, "r;g;b"]` pairs.
- **Hints:** the tips over the tray.

## Change art

1. Replace the PNGs in `game/assets/sprites/`. Keep the sizes and the "drawn pointing up" rule listed at the top of `tools/make_placeholder_art.py`.
2. Mark them as yours in `art/asset_sources.json` (`"source": "owner"`) so the placeholder script never overwrites them.

The object **Piece** has one animation per piece id.

## Change code

The external events **Systems** hold one JavaScript block per `src/*.js` file. Your own events go in **MyEvents**: they run every frame after the game, and a rebuild keeps them.

## After editing in GDevelop

Save, then run:

```
python3 tools/sync_from_gdevelop.py --check   # what changed
python3 tools/sync_from_gdevelop.py           # copy it back into data/ and src/
```

`tools/build_project.py` refuses to overwrite editor changes that are not synced.
