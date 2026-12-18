# Character data and assets

The catalogue snapshot was rechecked on 2026-11-30 against the official international roster: 53 Survivors / 36 Hunters.

- https://www.identityvgame.com/en/character/index.html
- https://sixhorse.game.easebar.com/news/outer/newslist.do?contentkind=35290&limit=100&start=1
- https://sixhorse.game.easebar.com/news/outer/newslist.do?contentkind=35292&limit=100&start=1
- Official model source: https://id5.163.com/nrzx/role.html

`src/data/characters.json` contains stable IDs, editable Thai/English names and role filters. `src/data/character-media.json` maps those IDs to local portraits, artwork and SVG framing metadata. `src/data/maps.json` lists scenes, overviews and floor/minimap images.

89 portraits and 89 full-body images are bundled. The 2026.12.04-r1 distribution contains no GLB model payloads; all characters use 2D artwork.

The 14-map catalogue includes 9 tournament maps and 5 other maps/variants. Images and diagrams come from Identity V BWIKI; retain attribution and observe its noncommercial-use notice. Full credits, scopes and exact source references: [ASSET_CREDITS.md](../ASSET_CREDITS.md). Machine-readable per-file provenance/hashes: `public/asset-manifest.json`.

Thai names are editable translations/transliterations, not a claim of exact official Thai localization. Role tags are practical filtering categories, not authoritative gameplay ratings. The catalogue is a dated snapshot and does not auto-update when the game adds a character. Bo1/Bo3 presets are examples, not official tournament rules.
