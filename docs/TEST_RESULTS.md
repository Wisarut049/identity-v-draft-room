# Revision 2026.12.04-r2 — 4 December 2026

| Check | Result |
| --- | --- |
| Frontend + Worker TypeScript | Passed |
| Unit/domain/assets/library tests | **138 passed, 0 failed** |
| HTTP/Durable Object/WebSocket tests | **20 passed, 0 failed** |
| Next production build and rendered-component checks | Passed |
| Multi-team storage regression | Saves 25 teams, edits team 2 without reordering/loss, reloads, merges current storage, imports draft/legacy/ready entries |
| Data protection | Corrupt JSON, duplicate IDs and quota failures do not overwrite saved teams; draft rosters cannot enter match config |
| Browser: actual team component in dialog | Saved team 2, name-only team 3, 8-member team 4, edited team 2, reloaded and verified persistence |
| Browser: keyboard and bulk entry | Typed `Two Edited` character-by-character with its space retained; Enter focused the next member; multiline paste filled all 8 roles |
| Browser: mobile width | 390 × 844 CSS viewport: saved team 5, dialog clientWidth/scrollWidth both 353px, save buttons 50px high, no horizontal overflow |
| Browser: post-draft controls | One click confirms each team, transitions to spawn stage, and locks the Hunter's Eversleeping area 10 without another dialog |
| Browser: artwork | All five decoded images ready with stageReveal / 0.78s computed styles; scene change captured fading artwork, subsequent capture fully visible; correct 2×2 / Hunter-half layout |
| Native OBS, physical phone, full live-app browser flow | Not tested in this turn |
| Deployment | Not performed; owner deploys |

Browser QA uses actual React controls and the domain reducer in an isolated fixture, not a real room. Network tests use the actual bundled Worker with Miniflare. Responsive QA is a real 390px iframe viewport, not phone hardware. Prior dated reports below describe their respective builds.

---

# Revision 2026.12.04-r1 — 4 December 2026

| Check | Result |
| --- | --- |
| Frontend and Worker TypeScript | Passed |
| Domain / assets / roster / map tests | **131 passed, 0 failed** |
| HTTP / Durable Objects / WebSocket | **20 passed, 0 failed** |
| Production Next.js build | Passed |
| Rendered React component checks | Passed: eight roster slots; Admin editors have no reason fields; 2D-only board; correct faction/player ownership; draft Hunter centre; lineup 2×2 left / Hunter right |
| New roster validation | 5 starters through 8 members, duplicate slot/name rejection, photo URL checks, legacy library migration, reserves accepted, coaches/wrong side rejected |
| Persistence | Registered reserve name/photo and coach roster survive SQLite Durable Object restart; spectator receives reserve through WebSocket |
| Animation implementation | Decoded-image readiness gates 0.78s translateY(38%) / opacity 0→1 / brightness .35→1 reveal. Stable keys prevent timer updates replaying it. Scene/pick changes replay. Reduced-motion and motion=off supported |
| Current browser visual QA | **Not available this turn**: no browser-control tool was exposed when inspected. Preview stopped. Do not treat prior-version browser checks below as verification of this animation or new roster UI |
| Native OBS / physical phone / actual PNG download | Not verified this turn |
| Deployment | Not performed; user deploys |

The offline preview is generated from the board components and embeds artwork, with a replay button. It is an illustration, not a multiplayer room. The full distribution now excludes unused GLB payloads. Historical check reports below refer to their dated builds.

---

# Player assignment / map-area revision — 3 December 2026

| Check | Result |
| --- | --- |
| Frontend + Worker TypeScript | Passed |
| Domain / assets / tournament / map-region tests | **124 passed, 0 failed** |
| HTTP / SQLite Durable Object / WebSocket integration | **19 passed, 0 failed** |
| Next.js production build | Passed |
| SSR board regression checks | Passed: S–S–H–S–S draft, Survivor 2×2 left and Hunter right half, assigned names and logos follow both side assignments |
| Region data | 9 maps checked against in-game reference images; 9/10/12 regions, correct image dimensions, unique bounded non-overlapping areas |
| Server area checks | All areas selectable; rejects invented/foreign IDs, occupied areas, extra floors, Eversleeping lower-right gap; Undo restores area IDs |
| Transport persistence | Eversleeping area 10 and assigned Hunter name survive actual Miniflare SQLite restart and reconnect |
| Browser visual review | Eversleeping 10 areas with elongated right area; Moonlit 12; Red Church staggered columns; character faces/names; lineup 2×2 + large Hunter |
| Browser component fixture | Confirmed both team name assignments; switched to Eversleeping; selected Hunter area 10; area disabled for other characters |
| Aspect ratio | Moonlit rendered ratio 1.44512 vs source 1000/692 = 1.44509; preserved without stretching |
| Offline preview | 19 states, all 9 researched spawn maps; embeds local images; no room token or realtime connection |
| Native OBS / physical phone / PNG download / whole live-app browser flow | Not newly verified |
| Cloudflare deployment | Not performed; owner deploys |

The browser fixture uses the actual React controls and domain reducer, but it is not a real multiplayer room. Transport tests use real bundled Worker code with Miniflare WebSockets and SQLite Durable Objects. Map boundaries were traced from published game screenshots, not from an official coordinate API; five other catalogue maps remain explicitly manual. See SPAWN_REGIONS.md for coverage and provenance.

Reproduce with `npm run check`, `npm run test:worker`, `node scripts/check-broadcast-ui.mjs`, `node scripts/export-broadcast-preview.mjs`, and `npm run build`.

---

# Tournament / 2D revision — 1 December 2026

| Check | Result |
| --- | --- |
| Frontend + Worker TypeScript | Passed |
| Domain / assets / tournament tests | **111 passed, 0 failed** |
| HTTP / SQLite Durable Object / WebSocket | **19 passed, 0 failed** |
| Next.js production build | Passed |
| Rendered-component checks | Passed: draft S–S–H–S–S; lineup 4S-left/H-right; team/player/logo ownership in both side assignments; old 3D settings render artwork |
| Browser visual review | Verified draft Hunter centered, team Hunter right, separate artwork-only right-half Hunter scene, spawn map and five character markers |
| Browser component interaction fixture | Verified saving a team then loading its name/logo/roster into RuleEditor; game 2 bans changed to 3 without changing base count 1; placing a spawn marker; referee skip confirmation; score review and final 3:1 confirmation |
| Logo containment | Wide and tall image frames checked; no logo overflow in desktop/390px board fixture |
| Built client chunks | No WebGLRenderer / GLTFLoader / CharacterModel / modelRenderer references |
| Native OBS, actual PNG download, physical phone, whole live-app browser flow | Not verified in this environment |
| Cloudflare deployment | Not performed; owner will deploy |

The component interaction fixture used the production React components with the actual domain reducer, inside an internal static test page. It was not a connected room. Realtime, durable restart, grouped commits, spawn locking, score persistence and prepare-versus-start behavior were verified separately through Miniflare integration tests.

The full managed app preview still fails during Wrangler startup with `uv_interface_addresses returned Unknown system error 1`. No network or runtime bypass was used. Static browser previews work. This limitation is not evidence of a production defect, but the owner should run the packaged update locally before deployment.

New tests cover grouped action rollback/privacy/Undo, score-gated waiting games, zero-zero results, spawn ownership/coordinates/floors/overlap, per-team spawn lock, map reset and Undo, profiles/global pool exhaustion, immutable roster snapshots and synchronization after a Durable Object restart. Old-room optional-field compatibility is retained.

Spawn positions are manually placed. Tests do not certify that a point is legal inside the game: an official spawn-coordinate set was not supplied or verified. All 89 artwork assets and 14 map packages remain unchanged.

Earlier records below describe earlier versions and are not current UI claims.

---

# Stage revision — 30 November 2026

Replaced the four-left/one-right archive layout with two Survivors, central Hunter, two Survivors. Muted slate/brass palette, larger character area, map backdrop, platform lights, lock entrance, turn emphasis, and optional `motion=off` for OBS. PNG's hidden board disables animation. No rules, protocol, persistence, dependencies or asset files changed.

| Check rerun for this stage revision | Result |
| --- | --- |
| TypeScript frontend + Worker | Passed |
| Domain and asset tests | 97 passed, 0 failed |
| Next.js production build | Passed |
| Generated offline preview in cloud Chrome | Verified five images, central Hunter, player/team labels, active turn and final state |
| Preview controls | Verified previous/next, autoplay advancing then pause, light/dark themes, motion toggle, transparent stage |
| Worker integration, deployment dry run, asset provenance | Prior results below retained; relevant backend/config/assets unchanged |
| All 87 WebGL model appearances, native OBS, actual PNG download, phone hardware | Not visually verified for this revision |
| Cloudflare deployment | Not performed; owner will deploy |

The browser review used the self-contained offline HTML through managed static preview. This successfully verifies the generated board's 2D appearance and controls; it does not verify multiplayer connectivity. The original Worker preview startup limitation below was not bypassed or fixed. An explicit HTML head/body also fixes preview-server script injection into SVG artwork.

The offline animation demo is clearly labelled as sample data and uses nine snapshots from the real domain state machine, with sample team/player names. It never connects to production or holds room tokens. The source app preserves keyed character/model nodes across timer updates; only newly mounted lock events replay the entrance.

# Earlier asset release — 30 November 2026 (prior verification)

| Check | Result |
| --- | --- |
| TypeScript frontend/domain + Worker | Passed |
| Domain and asset tests | **97 passed, 0 failed** |
| HTTP / SQLite Durable Object / WebSocket integration | **17 passed, 0 failed** |
| Next.js production build | Passed |
| Wrangler deployment dry run | Passed; asset, ROOMS and CREATE_LIMITER bindings resolved |
| Production dependency audit (`npm audit --omit=dev`) | **0 reported vulnerabilities** at verification time |
| Portrait / full-body coverage | **89 / 89 each**; local PNG files |
| Animated model coverage | **87 / 89**; self-contained GLB |
| Scene + top-down map coverage | **14 / 14**; includes floor/minimap images where published |
| Browser / native OBS / new PNG visual QA | **Not verified** in this revision |
| Cloudflare production deployment | Not performed; owner will deploy |

The new asset tests verify every catalogue ID, real image signatures/dimensions, valid framing metadata, asset sizes, exact provenance SHA-256 hashes, model headers, animation/mesh presence, embedded textures, buffer bounds, map completeness, and explicit fallback status for the two unavailable model sources. These checks validate the delivered files, not GPU rendering appearance.

The transport suite passed 17 tests, including Admin-only broadcast settings, public-state propagation, persistence/restart, private provisional selections, stale/replayed commands, timer alarms and a full Bo1. The added settings test covers built-in map IDs and display modes while accepting old room metadata without these optional fields.

## Verification limit

Managed browser preview could not start: Wrangler reported `uv_interface_addresses returned Unknown system error 1`, including after the execution environment restarted. The preview was stopped; application/network settings were not altered to bypass the environment. This is not proof of a production fault, but the new composition, map zoom controls, all 87 model appearances, new image export and native OBS still require visual verification in a working browser. No screenshot or visual success is claimed for this revision.

`BROADCAST_PREVIEW.html` is generated from the actual React board and domain state machine, has nine draft states, and embeds the displayed artwork/map image. It is a static offline preview with controls, not a multiplayer room or 3D preview. PNG export deliberately uses artwork rather than WebGL canvases.

**Missing:** No verified model download was found for Prodigy or Herztier in the checked official sources. Their real full-body images are included; these two entries remain marked as 2D. The bundle contains default characters, not every cosmetic skin or transformation.

Reproduce:

```bash
npm ci
npm run check
npm run test:worker
npm audit --omit=dev
node scripts/export-broadcast-preview.mjs
npm run build
npx wrangler deploy --dry-run --outdir .worker-build
```

## Historical checks on the previous version

The following checks apply to the November 9 release, **not** the revised broadcast board. The owner subsequently supplied a successful Cloudflare deployment log. That deployment was not performed or verified from this workspace.

### Verification — 9 November 2026

## Automated checks

| Check | Result |
| --- | --- |
| TypeScript frontend/domain strict check | Passed |
| TypeScript Cloudflare Worker strict check | Passed |
| Domain unit tests | **82 passed, 0 failed** |
| HTTP/DO/WebSocket integration tests | **16 passed, 0 failed** |
| npm dependency audit after Zod update | **0 vulnerabilities reported** |
| Next.js production static export | Passed |
| Wrangler deploy dry run | Passed; DO, rate limiter and assets bindings resolved |
| Live Cloudflare deployment | **Pending account authentication; no public URL verified** |

Reproduce with Node 24.12+:

```bash
npm ci
npm run check
npm run test:worker
npm audit
npm run build
npx wrangler deploy --dry-run --outdir .worker-build
```

## Dependency security update — 9 November 2026

Updated the pinned `zod` dependency from `4.1.12` to `4.6.7` to resolve the high-severity advisory `GHSA-mrhx-c7xc-m3w5` concerning excessive memory use during collection validation. Only the root Zod requirement and its package-lock entry changed. Type checks and all 98 automated tests passed again, and the npm registry audit reported zero known vulnerabilities at verification time. This is an audit result, not a guarantee against undisclosed vulnerabilities.

The production build also passed after removing a corrupt generated `.next` cache. Before that cleanup, Turbopack reported `Failed to open database` / `invalid digit found in string`. No application source changes were needed for the build.

Existing installations can update without replacing the project:

```bash
npm install zod@4.6.7 --save-exact --registry=https://registry.npmjs.org/ --fetch-retries=5 --maxsockets=3
npm audit
```

References: https://github.com/advisories/GHSA-mrhx-c7xc-m3w5 and https://github.com/colinhacks/zod/pull/6652

The Worker suite runs real bundled Worker code in Miniflare/workerd with SQLite Durable Objects. It covers four scoped invitation links, cross-room/invalid token rejection, origin/payload/rule checks, simultaneous four-role WebSocket updates, private provisional selections, role/turn restrictions, forbidden client TIMEOUT, duplicate request replay, conflicting revisions, reconnect state, alarms while no clients are connected, random/wait-admin policies, SQLite state/Undo/receipt persistence across runtime restarts, replacement matches, archive access control, and a complete Bo1.

Domain tests cover data-driven ordering, interleaved steps, zero bans, Bo1 and multigame/global-ban behavior, side ownership, pool exhaustion across games, clock boundaries, all timeout modes, Admin interventions, mid-match rule edits, Undo/Reset, serialization, and preset validation.

## Browser checks actually performed

- Created a room using Quick Bo1 and recovered Admin invitation links.
- Changed rules through the Admin dialog with a logged reason and disabled timer.
- Opened separate Admin, Team A and Team B pages; completed 2 bans + 4 Survivor picks + 1 Hunter pick through Select/Confirm.
- Verified final Bo1 shows completed draft, one game, and all screens display matching choices.
- Reloaded the same room and recovered state.
- Inspected OBS view; body background computed as transparent and the board contains both team names, game, picks and bans.
- Exported PNG; decoded and visually inspected the 2400-pixel-wide image, including readable Thai text.
- Exported JSON; parsed it and verified finished status, one game, seven records, five picks, nine audit events, no access object or undoStack.
- Created a new Bo3 in the same room with custom team names, Team B on Survivor first, zero bans, disabled timer, and a reordered Hunter pick; added/deleted a step in the UI.
- Verified the previous Bo1 appears in the Admin archive download list.
- Checked desktop layout and corrected horizontal overflow, local HTTP request IDs, quoted-name monograms and duplicate placeholder lettering.

Browser verification used a managed local preview, not a deployed Cloudflare account. Mobile responsive CSS is implemented but has **not** been manually tested on a physical phone. OBS page was browser-tested; the native OBS application was not available. No large tournament/load test or multi-region production latency measurement was performed.

One initial integration setup failure was caused by a temporary module path outside workerd's root; a persistence adapter option also needed updating for the pinned Miniflare version. Both were fixed before the passing run. One Turbopack cache failure recovered on the next build; final production build and dry-run both passed.
