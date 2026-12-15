# Token parts

Top-down token parts (bases, jackets, arms, heads and hair, hats and helmets) cut from four part sheets that Flick
supplied for Lantern on 15 Dec 2026. `manifest.json` names every part and says which sheet it came from (`sheet`)
and where on that sheet (`box`: x, y, width, height in the sheet's pixels).

| sheet | what it is |
|---|---|
| `gritty` | Gritty Top-Down VTT Token Asset Pack (period: hats, coats, lanterns, revolvers) |
| `cyber1` | Cyberpunk VTT Modular Token Sprite Sheet |
| `cyber2` | Cyberpunk Top-Down Character Asset Sheet |
| `scifi3` | Sci-Fi RPG Token Partsheet |

`tools/tokenparts/` cuts them; `shared/tokenparts.js` and `public/js/tokenparts-ui.js` put them together.
