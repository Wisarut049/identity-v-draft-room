# Asset credits — catalogue checked 2026-11-30; 2D distribution 2026.12.04-r1

The Manor is an independent community tool. Character/map IP belongs to NetEase and the relevant rights holders. Download availability is not a transfer of copyright or a general commercial licence.

## Character portraits and artwork

| Asset | Included | Source |
| --- | --- | --- |
| Character portrait PNG | 89 / 89 | Official international roster `imageUrl` |
| Transparent full-body PNG | 89 / 89 | Official CN `lh` artwork, or international character article image |

Primary pages:
- https://www.identityvgame.com/en/character/index.html
- https://id5.163.com/nrzx/role.html

Data used by those pages:
- https://sixhorse.game.easebar.com/news/outer/newslist.do?contentkind=35290&limit=100&start=1
- https://sixhorse.game.easebar.com/news/outer/newslist.do?contentkind=35292&limit=100&start=1
- https://id5.res.netease.com/pc/gw/20220408094220/js/app/data-gonglue_c4c3873.js

The current archive includes 2D artwork only. SVG viewBox framing removes transparent margins from the display without altering the original PNG files. Older releases also included model payloads; those are not part of this distribution.

Use the rights holder's applicable terms for fan content, tournaments and streams. This package does not grant permission for commercial exploitation of their assets.

## Map scenes and layouts

Map image/diagram source: Identity V BWIKI, https://wiki.biligame.com/dwrg/地图

The wiki's displayed notice states that it is community-maintained, some material is supplied by the official publisher, reuse requires attribution, and **commercial use is prohibited**. Retain credit when reusing these files; obtain separate permission for uses beyond those conditions. No claim that the map images have an unrestricted/open-source licence is made.

Included scenes and top-down layouts:
1. Arms Factory
2. Sacred Heart Hospital
3. Red Church
4. Lakeside Village
5. Moonlit River Park
6. Leo's Memory
7. Eversleeping Town
8. Chinatown
9. Darkwoods
10. White Sand Street Asylum
11. Golden Cave (three layout sections)
12. Kreiburg Racecourse
13. Red Church (Night)
14. Eversleeping Town (Large)

Floor/minimap images are included when available on the source map page. The large Eversleeping Town scene uses its published launch illustration. The catalogue covers these permanent maps/variants, not every temporary event map or user-created Scribbled Ideas map. The first nine are tagged for the referenced IVC NA/EU 2026 pool; other tournaments may use a different pool:
https://www.identityvgame.com/en/news/official/20260630/35287_1306174.html

## Provenance

`public/asset-manifest.json` records every downloaded file's local path, exact source URL, source page, byte count and SHA-256 hash. `npm test` checks that all assets are present, match those hashes, and that model buffers/textures are self-contained. No runtime requests to the source sites are needed.

## Application design and third-party software

The green/gold dossier layout, CSS architecture, custom stage background, event seal and app UI were developed for The Manor. The reference clip informed the kind of broadcast information to show, not the final arrangement, colour scheme, rings, logos or imagery. No source UI code, artwork, audio, logo or video was taken from that creator.

Three.js: MIT; Lucide: ISC; Cormorant Garamond and Noto Sans Thai: their upstream OFL licences distributed through Fontsource. See installed package licence files. Game art is not covered by those software licences.
