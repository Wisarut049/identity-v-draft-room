# Architecture — Complete application

## Data model

| Model | ความหมายและข้อมูลสำคัญ |
| --- | --- |
| `Room` | id, createdAt, hashes สำหรับสิทธิ์ 4 แบบ และ match ปัจจุบัน; เป็นข้อมูลส่วนตัวของ server |
| `Match` | config, rules, catalog snapshot, games, currentGameIndex, status, revision, audit, undoStack |
| `MatchConfig` | ชื่อทีม, format, gameCount, startingTeam และ side schedule |
| `Game` | number, phase, sides, resolved plan, rulesSnapshot, records, turn, timestamps |
| `Rules` | schemaVersion, ชื่อ TH/EN, banCounts, steps, globalBan และ timer |
| `Step` | id, team selector, ban/pick และ characterSide |
| `ResolvedStep` | step ที่ resolve selector เป็น A/B แล้วก่อนใช้ในเกม |
| `Character` | id, ชื่อ EN/TH, side, role tags, imagePath |
| `Turn` | stepIndex, startedAt, deadlineAt, awaitingAdmin และ private provisional selection |
| `DraftRecord` | ผล locked/skipped ของแต่ละ step รวม action, team, characterId และ eventId |
| `AuditEvent` | revision, actor, kind, gameNumber, timestamp, data ที่อธิบายการกระทำ |

`Actor` ไม่ใช่ข้อมูลที่เชื่อจาก client; Worker สร้างจากสิทธิ์ของ token ที่ตรวจแล้ว

## State machine

```mermaid
stateDiagram-v2
    direction TB
    [*] --> waiting
    waiting --> ban: first step is ban
    waiting --> pick: first step is pick
    ban --> ban: next step is ban
    ban --> pick: next step is pick
    pick --> pick: next step is pick
    pick --> ban: next step is ban
    ban --> locked: no steps left
    pick --> locked: no steps left
    locked --> waiting: score recorded / Admin prepares next game
    locked --> finished: final game
```

ภาพนี้อธิบาย effective phase ของ match. ภายในเก็บ `Game.phase = locked` เมื่อเกมจบ และตั้ง `Match.status = finished` **ใน dispatch เดียวกัน** ถ้าเป็นเกมสุดท้าย จึงไม่มีช่วงรอ NEXT_GAME สำหรับ Bo1 ฟังก์ชัน `phaseOf()` รวมข้อมูลทั้งสองให้ UI ใช้

engine ไม่มี array ลำดับเล่นสำเร็จรูปในโค้ด: อ่าน `game.plan[stepIndex]` และเปลี่ยน phase ตาม `step.action` เท่านั้น ลำดับตั้งต้นอยู่ใน JSON preset

Undo/Reset เป็นคำสั่งแก้ไขโดย Admin ที่สามารถย้อน transition ได้ และมี audit แยกเสมอ

## Team selectors และฝั่ง

| ค่า `Step.team` | ทีมที่ได้เทิร์น |
| --- | --- |
| `A`, `B` | ทีมที่ระบุโดยตรง |
| `starting` | `config.startingTeam` |
| `other` | ทีมตรงข้ามกับ startingTeam |
| `survivor` | ทีมที่เป็น Survivor ในเกมนั้น |
| `hunter` | ทีมที่เป็น Hunter ในเกมนั้น |

`characterSide` เป็นค่าแน่นอน `survivor` หรือ `hunter` ทุก step. `pick` ถูกต้องเมื่อทีมของ step เป็นเจ้าของฝั่งนั้นเท่านั้น. การเลือก selector ตามฝั่งช่วยให้ preset สลับทีมระหว่างเกมได้โดยไม่ต้องเขียนลำดับใหม่

`alternate` สลับจาก firstSurvivorTeam ตามเลขเกม ส่วน `manual` ต้องมีหนึ่งค่าให้ครบทุกเกม Bo1 ใช้ firstSurvivorTeam หรือ manual array หนึ่งค่าเลือกฝั่งได้

คำสั่ง SET_SIDES เปลี่ยนเฉพาะเกมปัจจุบันก่อนมี record ไม่เปลี่ยน schedule เกมในอนาคต หากเริ่ม commit แล้วต้อง Reset ก่อนเพื่อไม่ให้ตัวที่ล็อกอยู่ย้ายเจ้าของเงียบ ๆ

## Validation

- Runtime schemas เป็น strict objects: ตรวจ enum, ช่วงจำนวน, ids, ความยาว, reason และปฏิเสธ fields เพิ่มเติม
- Bo1/3/5 ต้องมีจำนวนเกม 1/3/5 ตรงชื่อ; Custom รับ 1–99 เกม
- Catalog ไม่มี id ซ้ำ; step ids ไม่ซ้ำ
- ต้องมี pick Survivor 4 และ Hunter 1; จำนวน ban ใน steps ต้องเท่ากับ banCounts ของ target side และอนุญาต 0
- ตรวจ pick ownership ทุกเกมตาม side schedule
- ตรวจจำนวนตัวละครแยกฝั่งสำหรับ ban + pick ทุกเกม ไม่ใช่เฉพาะเกมแรก
- ตรวจความจุในกรณีที่ทุกเทิร์นล็อกตัวละครสำเร็จ หากมีประวัติแล้วใช้ผลจริงของเกมเก่า รวม skipped ที่ไม่กินตัวละคร
- ไม่เปลี่ยน committed prefix ระหว่างแก้กฎ; ตรวจ new global policy ไม่ขัดกับตัวที่ล็อกในเกมปัจจุบัน

ตัวอย่าง Bo3: Survivor 4 picks + 1 ban ต่อเกม, carry picks อย่างเดียว ต้องมีอย่างน้อย **13 Survivors**: 4 จากเกมแรก + 4 จากเกมสอง + 5 ที่เกมสามต้องใช้ หาก carry bans ด้วยต้องมี 15

Bo1/Custom 1 เกมบังคับ `globalBan.enabled = false`. Validation คืน warning ถ้าข้อมูลนำเข้าพยายามเปิดไว้

## Commands และสิทธิ์

| Command | ผู้เรียก | ผลหลัก |
| --- | --- | --- |
| START_MATCH | Admin | validate แล้วเริ่ม step แรก |
| SELECT_CHARACTER | ทีมที่มีเทิร์น | ตั้ง provisional selection; ไม่ ban/pick จริง |
| CONFIRM_SELECTION | ทีมที่มีเทิร์น | ตรวจซ้ำแล้ว commit selection และไป step ถัดไป |
| NEXT_GAME | Admin | ต้องมี score; สร้างเกมถัดไปเป็น waiting ไม่มี clock |
| START_GAME | Admin | เริ่มเกมที่ waiting เท่านั้น |
| SELECT_CHARACTERS / ADMIN_LOCK_BATCH | ทีมที่มีเทิร์น / Admin | เลือก/ล็อกกลุ่ม step ต่อเนื่องแบบ atomic |
| PLACE_SPAWN / LOCK_SPAWNS | เจ้าของตัวละครหรือ Admin | วางพิกัด/ล็อกจุดเกิดหลังดราฟต์ |
| SET_SPAWN_MAP / SKIP_SPAWN | Admin | รีเซ็ตจุดเกิดหรือข้ามพร้อมเหตุผล |
| RECORD_SCORE | Admin | บันทึกคะแนนเกมที่จบดราฟต์และล็อกจุดเกิดแล้ว |
| SET_SCENE | Admin | เปลี่ยนหน้าถ่ายทอดสดและชั้นของแผนผัง |
| TIMEOUT | ระบบเท่านั้น | random / skip / wait_admin |
| SKIP_TURN | Admin | สร้าง skipped record พร้อม reason |
| ADMIN_LOCK | Admin | เลือกโดยผู้ตัดสิน แต่ยังต้องผ่านกฎตัวละครและฝั่ง |
| ADD_TIME | Admin | ต่อเวลา และปลด hold จาก wait_admin |
| EDIT_RULES | Admin | ตรวจ, เปลี่ยนกฎ และบันทึก before/after/reason |
| SET_SIDES | Admin | เปลี่ยน Survivor team; Hunter คืออีกทีม |
| RESET_GAME | Admin | ล้างเกมปัจจุบันและเริ่มใหม่; ไม่ล้างเกมก่อนหน้า |
| UNDO | Admin | ย้อนการเปลี่ยนที่ commit ล่าสุด รวมแก้กฎ/Reset/Next |

ทุก command ต้องมี `expectedRevision`. การ Select ก็เพิ่ม revision เพื่อให้ Confirm อ้าง state ล่าสุด การส่งซ้ำด้วย revision เก่าถูกปฏิเสธด้วย STALE_REVISION แล้วให้ client sync; domain แยกจาก transport; Durable Object มี persistent request-id receipts ป้องกัน replay ซ้ำ

ไม่มีคำสั่งแก้ config กลางเกมในชุดนี้: config ถูกกำหนดตอน createMatch. หน้า Admin ตั้ง config ก่อนสร้าง/เริ่ม match ผ่านหน้า Rule Builder ก่อนสร้างห้องหรือแมตช์ใหม่ ส่วนกฎระหว่างเล่นแก้ได้ด้วย EDIT_RULES

## Timer

เวลาเป็น Unix milliseconds จาก server. `deadlineAt = now + seconds * 1000`; client รับ serverNow และ deadlineAt เพื่อวาดหน้าจอเท่านั้น

- ตอน `now >= deadlineAt` ทีมเลือกหรือ Confirm ไม่ได้ แม้ scheduler ยังไม่ได้ประมวลผล TIMEOUT
- random ใช้รายการที่ server กรองแล้ว และ callback `randomIndex(maxExclusive)` จาก trusted context; Worker ใช้ Web Crypto getRandomValues กับ rejection sampling
- skip บันทึก `characterId = null` และไป step ถัดไป รวม pick ด้วย
- wait_admin ไม่ไป step ถัดไปและล้าง provisional selection; Admin เพิ่มเวลา, lock หรือ skip ต่อได้
- ADD_TIME ใช้ `max(now, oldDeadline) + addedSeconds`; ถ้าหมดเวลาแล้วก็ยังได้เวลาที่เพิ่มเต็มจำนวน
- Undo ต่ออายุเทิร์นที่กลับมาด้วยเวลาปกติเต็มจำนวน และล้าง provisional choice ไม่กู้ deadline ที่หมดไปแล้ว
- เปลี่ยนการตั้งค่า timer ผ่าน EDIT_RULES จะเริ่มเวลาเทิร์นปัจจุบันใหม่ หากเปลี่ยนเฉพาะกฎอื่นคง deadline เดิมไว้
- scheduler ทำงานช้าไม่ข้ามหลายเทิร์นติดกัน; เทิร์นถัดไปเริ่มนับจากเวลาที่ประมวลผลจริง

## Global ban และประวัติ

Global ban เป็นค่าที่คำนวณจาก canonical records ของเกมก่อนหน้าที่ locked โดยใช้ global policy ปัจจุบัน และเป็น match-wide สำหรับทั้งสองทีม ไม่มี mutable global-ban cache ที่อาจค้างหลัง Undo/Reset

การแก้ carryPicks/carryBans มีผลย้อนหลังต่อการคำนวณตัวที่ห้ามใช้จากเกมก่อนหน้า engine จะปฏิเสธถ้าทำให้ตัวที่ล็อกในเกมปัจจุบันผิดกฎ หรือ pool สำหรับเกมที่เหลือไม่พอ

เกมที่จบแล้วมี rulesSnapshot ของตัวเอง; แก้กฎระหว่างเกมไม่เขียน snapshot ของเกมก่อนหน้าใหม่ ประวัติ EDIT_RULES มีทั้งกฎเดิมและกฎใหม่

Audit เป็น append-only แม้ Undo/Reset. UNDO มี undoneEventId และ RESET มี removedRecords. ผล draft ที่ใช้เล่นจริงอ่านจาก `games[].records`; ผู้ชมประวัติอ่าน audit และแสดงรายการที่ถูกย้อนตาม undoneEventId ไม่ควรนับ audit ทั้งหมดเป็น lineup ปัจจุบัน

Undo stack เป็น server-private snapshot ก่อน committed mutation ทุกชนิด ไม่บันทึก Select เป็นจุด undo และการ Undo เองไม่สร้าง undo checkpoint ใหม่ เพื่อให้ย้อนหลายรายการต่อเนื่องได้

## Public state และ reconnect

`roomView()` คืน id, serverNow, publicMatch. ไม่มี access token/hash, undoStack หรือ actor subject. การกดเลือกค้างไว้ดูได้เฉพาะทีมเจ้าของและ Admin ฝ่ายตรงข้าม/ผู้ชมได้รับ null จน Confirm

snapshot เป็น detached copy พร้อม revision และ deadline ล่าสุด เหมาะกับ reconnect/sync และส่งผ่าน WebSocket ใน Worker

## สัญญาของ Server adapter

1. สร้างลิงก์สิทธิ์ 4 แบบด้วย token สุ่ม entropy สูง เก็บ hash และตรวจ token ตอน handshake; room id อย่างเดียวไม่ใช่สิทธิ์
2. สร้าง Actor จาก session ที่ตรวจแล้ว ไม่รับ role, teamId, now, randomIndex จาก payload
3. ทุก action เรียก dispatch ฝั่ง server รวม Admin; validate schemas ก่อนทำงาน
4. serialize mutation ต่อห้อง/ใช้ transaction หรือ compare-and-swap กับ revision ก่อน persist. หากใช้หลาย process การเช็ก revision ใน object อย่างเดียวไม่พอ
5. บันทึก authoritative state และ audit ก่อน broadcast; ส่ง snapshot ที่กรองตาม viewer แต่ละคน
6. reconnect อ่าน snapshot ล่าสุด. timer scheduler ต้องตรวจเกม, step, revision และ deadline ปัจจุบันก่อนดำเนินการ และกู้ deadline หลัง restart
7. บันทึก match/archive แบบถาวร; in-memory reducer ไม่ได้ทำให้ข้อมูลอยู่รอดหลัง server restart
8. map DomainError codes เป็นข้อความ TH/EN และส่ง sync เมื่อ STALE_REVISION; ไม่ส่ง stack trace หรือ room secrets

Worker ในชุดนี้ทำตามสัญญาเหล่านี้ และมี integration tests แยกจาก domain tests


## Cloudflare adapter

Next.js exports static HTML/JS/CSS to `out/`. Cloudflare Worker serves assets and HTTP API on one origin. A SQLite-backed Durable Object named by room UUID owns all reads/writes and hibernatable WebSocket sessions for that room.

Each command is strict-schema parsed, authenticated, serialized, checked against matchId/revision and dispatched through the domain reducer. State, undo snapshot, request acknowledgement receipt and next alarm are committed in a single async SQLite storage transaction. The response and per-role broadcast occur after that transaction. Durable alarms dispatch system-only TIMEOUT; clients cannot create a system Actor.

`undo` snapshots are separate SQL rows, not part of every stored/public match payload. `archives` hold replaced matches; only Admin can list/download them. `receipts` prevent duplicate mutations when a client reconnects and resends an unacknowledged request. The same requestId with different payload is rejected.

## Access links

A room starts with a cryptographic 256-bit Admin secret. Team/spectator secrets are deterministic HMAC derivations of that secret, role and roomId. Only SHA-256 hashes and access versions persist in SQLite; authorized Admin can reconstruct invitations after reload by presenting the Admin token. A team token cannot derive another role's token.

Links put the token in the URL fragment. HTTP sends it in Authorization; WebSocket authentication uses a token-prefixed subprotocol alongside idv-draft-v1. The server echoes only idv-draft-v1. Tokens do not enter API query strings or match export. Referrer policy is no-referrer. There is no third-party analytics script.

Client opens an authenticated HTTP check, then WS, estimates server clock offset from each snapshot, and reconnects with bounded exponential backoff. A denied/missing invitation stops automatic retry and shows an error. Only stale-revision/match-changed errors trigger sync; rate errors cannot create a sync loop.

## Interface

RuleEditor configures data, never an alternate implementation of rules. Client validation improves feedback; server always validates again. Native dialog supplies modal focus behavior, all controls have labels, drag steps also have keyboard/mobile buttons, and reduced-motion is supported. UI language is persisted locally. Character roles are tags, not permission logic.

Overlay shares the spectator connection and renders no mutation controls. Export PNG captures the current game board; JSON contains the entire current match including its game history and audit events, excluding access hashes, Actor subjects, and private undo snapshots.

## Tournament extension — 1 December 2026

`Rules.gameProfiles` optionally maps one-based game numbers to `{steps, banCounts}`. `rulesForGame` resolves the profile when creating `Game.plan` and `rulesSnapshot`; validation resolves every game's plan before counting future global exhaustion. Executed steps cannot be rewritten. Timer/global policy remain match-wide.

After draft lock, optional `Game.spawn` tracks map, normalized coordinates, floor, locked teams and selecting/locked phase. `Game.score` records team-owned numeric scores and a referee note. These fields are persisted and included in Undo snapshots. They do not reopen the final draft's `Match.status = finished`, preserving Bo1's original contract.

`batchSteps` finds the consecutive same-team/action/character-side prefix. SELECT_CHARACTERS keeps ordered provisional IDs private; CONFIRM_SELECTION commits them against the cloned state in one revision/audit event. Any failure leaves the original match untouched. Timeout acts on one step as before.

NEXT_GAME requires a score and creates a waiting game. START_GAME creates the first deadline. No clock exists in the prepared state. The Worker also requires a score before replacing a locked match. Roster library data stays client-local; only a selected roster snapshot becomes part of MatchConfig and the room's broadcast metadata.

### Post-draft identity mapping

`Game.players` holds a per-game mapping from locked character IDs to player names and each team's confirmation. Draft completion initializes an empty mapping; the next/reset game never inherits it. `ASSIGN_PLAYERS` checks ownership, exact character set and distinct nonblank names before committing atomically. Spawns and score wait for both confirmations. Admin reopening clears placements and requires both teams to confirm again. `src/domain/players.ts` supplies the shared display lookup with legacy fallback only for old games without the mapping.

The spawn board reads map-specific regions from `src/data/spawn-regions.json` (9, 10 or 12 areas). Rectangles follow the reference image including staggered Red Church columns and Eversleeping’s elongated tenth area. The server validates area IDs, derives display-centre coordinates, and enforces unique area occupancy on floor 0. Unknown/legacy maps remain explicitly manual. These are area boundaries traced from in-game screenshots, not an exact spawn-coordinate API.
