# HTTP and WebSocket contract

All traffic is same-origin. HTTP JSON responses use no-store, nosniff and no-referrer. Never publish a raw Room object.

| Route | Access / behavior |
| --- | --- |
| GET `/api/health` | Runtime health, no auth |
| GET `/api/catalog` | New-match character catalog |
| GET `/api/presets` | Built-in Bo1/Bo3 definitions |
| POST `/api/validate` | Validate `{preset}` or `{config,rules}` |
| POST `/api/rooms` | Create room; returns roomId and four links |
| GET `/api/rooms/:id` | Bearer token; filtered state and authenticated role |
| GET `/api/rooms/:id/links` | Admin only; reconstruct invitations |
| GET `/api/rooms/:id/archives` | Admin only; 100 latest archived match metadata |
| GET `/api/rooms/:id/archives/:matchId` | Admin only; sanitized full match |
| POST `/api/rooms/:id/command` | Authenticated JSON client message |
| GET `/api/rooms/:id/ws` | Upgrade; protocols `idv-draft-v1` and `token.<link secret>` |

A client sends:

```json
{
  "type": "command",
  "requestId": "unique-random-command-id",
  "matchId": "current-match-id",
  "command": { "type": "CONFIRM_SELECTION", "expectedRevision": 2 }
}
```

Or `{ "type": "sync" }` to receive the current snapshot. Creating a fresh match uses `type: "new_match"`, requestId, current matchId, expectedRevision, setup and reason; Admin only.

Server replies:

- `state`: `{type, role, state: {id, serverNow, match}}`
- `ack`: `{type, requestId, appliedRevision, matchId, replayed}`
- `error`: `{type, requestId?, error: {code, message, issues}}`

HTTP failures return `{error}` with 400 for validation/command rejection, 401 for unauthorized, 404 for missing rooms, 429 for rate limits and 500 for generic internal errors. Cross-origin requests return 403. Stack traces are never sent.

A successful mutation broadcasts the newest per-role state before returning its acknowledgement. The client waits for ACK before releasing its busy state. Reconnect resends pending envelopes unchanged; persisted receipts make that idempotent. A reused request ID with different data is rejected. `matchId` prevents an old command from accidentally modifying a new match whose revision happens to match.

`TIMEOUT` exists in the domain command union but only a trusted system actor may run it. The Worker never grants that actor to a link session.

Maximum JSON payload 128 KiB; preset import UI 100 KB. Tokens are never accepted from the path role segment: only the verified secret determines role. The native WebSocket protocol is intentionally not Socket.io wire-compatible.

## Broadcast metadata (29 November 2026)

Admin command: `{ type: "SET_BROADCAST", gameNumber, broadcast, reason, expectedRevision }`.
`broadcast` follows the strict `BroadcastSettings` contract in `src/domain/types.ts` and is stored on the current `Game.broadcast`. Existing rooms without that field use defaults. Wrong-game edits return `GAME_CHANGED`; stale revisions return `STALE_REVISION`. Read-only roles cannot edit it. The command is allowed after draft completion and preserves draft rules, records and deadlines. It is persisted, audited and undoable through the existing command transport.

## Built-in assets and display mode (30 November 2026)

`BroadcastSettings.mapId` is optional and, when present, must match `src/data/maps.json`. `renderMode` is optional and accepts `3d` or `artwork`. Older room metadata without these keys remains valid. These values travel through the same Admin-only, audited `SET_BROADCAST` transport. The active UI always renders 2D artwork; the 3d value is accepted only for old-room compatibility. The Worker never fetches third-party images/models.

## Tournament commands — 1 December 2026

All commands retain `expectedRevision` and the existing authenticated request envelope.

| Command | Additional fields | Access |
| --- | --- | --- |
| START_GAME | none | Admin; current game must be waiting |
| SELECT_CHARACTERS | characterIds: string[] (empty clears selection) | Active team |
| ADMIN_LOCK_BATCH | characterIds: string[], reason | Admin |
| SET_SCENE | scene: auto/draft/spawn/lineup, optional floor | Admin |
| SET_SPAWN_MAP | gameNumber, mapId, reason | Admin; resets all positions |
| PLACE_SPAWN | gameNumber, characterId, position: {x,y,floor} | Owning team / Admin |
| LOCK_SPAWNS | gameNumber, teamId | Same team / Admin |
| SKIP_SPAWN | gameNumber, reason | Admin |
| RECORD_SCORE | gameNumber, scores: {A,B}, reason | Admin |

NEXT_GAME now requires a recorded score and prepares a waiting game. START_MATCH or START_GAME starts that waiting game explicitly. New-match replacement of a locked draft also requires scoring. Bo1 has no NEXT_GAME.

Spawn x/y are finite normalized numbers from 0 to 1. Floor 0 means overview; 1..N index map.floors. This applies to legacy/manual maps. Researched area maps use floor 0 and an optional zoneId, canonicalised to a known area by the server. Display floor is synchronized in BroadcastSettings.spawnFloor. New fields remain optional when reading old room snapshots.

## Player assignment and map-specific regions (3 December 2026)

- `ASSIGN_PLAYERS { gameNumber, teamId, names: Record<characterId, playerName> }`: team owner or Admin, only after draft. Exact set of locked picked IDs for that team; trimmed 1–50 character names; case/NFKC-insensitive uniqueness within team. One atomic commit confirms that team. Both teams must confirm before placing/locking/skipping spawns or scoring.
- `REOPEN_PLAYERS { gameNumber, reason }`: Admin only, before scoring. Retains name suggestions, clears both confirmations and every spawn position/lock. Logged and undoable.
- New completed drafts include `game.players { phase, names, lockedTeams }`. Never use broadcast roster order as assignment when this field exists. Old completed games without it retain their legacy display names.
- Known maps use `layout: "regions"`. `PLACE_SPAWN.position` may include `zoneId`; IDs are map-specific and checked against `spawn-regions.json`. Server derives canonical display-centre coordinates from that ID. Without an ID, the server accepts only a coordinate inside an actual area. Floor must be 0; occupancy is unique across all five characters. Regions are not exact in-game spawn points. Unknown/legacy maps retain manual coordinates and valid floor indexes.
- Assigned names, confirmations and area IDs/positions persist with the same Durable Object state, revision guards, reconnect snapshots, JSON exports and append-only audit.
