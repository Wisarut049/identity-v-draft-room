> รุ่น **2026.12.04-r2**: บันทึกทีมเป็นร่างได้, บันทึกแล้วเพิ่มทีมถัดไป, วางรายชื่อหลายคน, แก้การพิมพ์ชื่อมีช่องว่าง, ปุ่มใหญ่ขึ้นและลดการยืนยันซ้ำ ดู [วิธีใช้และอัปเดต](docs/USABILITY_UPDATE.md)

เริ่มที่ **[คู่มือเปิดเว็บและอัปเดต Cloudflare บน Windows](docs/RUN_DEPLOY_TH.md)** มีวิธีแตกไฟล์ให้ถูกที่ ย้ายรายชื่อทีมจาก localhost ไปเว็บจริง และแก้หน้าเก่าค้าง

> อัปเดต 3 ธันวาคม 2026: หลังดราฟต์ให้จับคู่ผู้เล่นกับตัวละครก่อนเลือกเขตเกิดตามแมพ 9/10/12 เขต พร้อมรูปหน้าและชื่อ หน้ารูปรวมใช้ Survivor 2×2 ซ้าย / Hunter ครึ่งขวา พร้อมป้ายชื่อ รายละเอียดใน `docs/TOURNAMENT_UPDATE.md` ห้องเก่ายังอ่านได้ — ไม่ต้องเปลี่ยน dependency

# The Manor — Identity V Pick / Ban

เว็บแอปห้องดราฟต์ Survivor 4 คน / Hunter 1 คน: **Next.js + TypeScript + Tailwind CSS**, เซิร์ฟเวอร์ **Cloudflare Workers + SQLite Durable Objects + native WebSocket**

มีหน้า Admin, ทีม A/B, ผู้ชม, Rule Builder, OBS Overlay, ประวัติ และ export PNG/JSON

**รุ่น 1 ธันวาคม 2026:** ภาพ 2D พร้อมแอนิเมชันเท่านั้น หน้าดราฟต์ Survivor 2–Hunter กลาง–Survivor 2 โดยทีมฮันอยู่ขวา; หน้ารูปรวมให้ฮันครึ่งขวา เพิ่มเลือกจุดเกิด, ยืนยันหลายตัวพร้อมกัน, กฎแยกรายเกม, ลงคะแนนก่อนตาถัดไป, เตรียมเกมแล้วรอ Admin กดเริ่ม และคลังทีม/ผู้เล่น/รูปแบบบันทึกในเบราว์เซอร์

ดู [วิธีอัปเดตและใช้ฟีเจอร์ใหม่](docs/TOURNAMENT_UPDATE.md), [คู่มือถ่ายทอดสด](docs/BROADCAST.md), [เครดิตภาพ](ASSET_CREDITS.md) และ [ผลตรวจพร้อมข้อจำกัด](docs/TEST_RESULTS.md) คลังเดิมมี portrait/ภาพเต็มตัวครบ 89 ตัว และฉาก/แผนผัง 14 แมพ ชุดเต็มรุ่นนี้มีเฉพาะภาพ 2D ไม่รวมไฟล์โมเดล 3D

เปิด `BROADCAST_PREVIEW.html` เพื่อดูตัวอย่างภาพนิ่งออฟไลน์ก่อนติดตั้ง ตัวอย่างนี้ไม่มีห้อง realtime หรือ WebGL

## เริ่มในเครื่อง (Windows / macOS / Linux)

ติดตั้ง Node.js **24.12 ขึ้นไป** แล้วเปิด Terminal/PowerShell ในโฟลเดอร์นี้:

```bash
npm ci
npm run check
npm run test:worker
npm run dev
```

เปิด **http://localhost:8787** → กด **Bo1 ด่วน** → **ลิงก์เชิญ** → ส่งลิงก์ให้แต่ละฝ่าย → Admin กด **เริ่มแมตช์**

- การสร้างห้องไม่ต้องสมัครสมาชิก เก็บลิงก์ Admin ไว้; ผู้ถือแต่ละลิงก์มีสิทธิ์ตาม token นั้น
- ทีมแตะเลือกตัวละครได้หลายตัวในกลุ่มเทิร์นต่อเนื่องเดียวกัน แล้วกด **ยืนยันแบน / ล็อกตัวละคร** อีกครั้ง
- `npm run dev -- --port 8788` เปลี่ยน port; ตัวเซิร์ฟเวอร์ฟังบน `0.0.0.0` ทดสอบมือถือผ่าน IP เครื่องใน Wi-Fi เดียวกันได้
- Wrangler เก็บข้อมูลทดสอบไว้ใน `.wrangler/`; ไม่ต้องเปิดบัญชี Cloudflare เพื่อรันในเครื่อง
- เมื่อแก้หน้าเว็บ ให้รัน `npm run build` แล้วรีเฟรชหน้า ส่วน Worker reload เมื่อแก้ source

## Deploy ไป Cloudflare

```bash
npx wrangler login
npm run deploy
```

คำสั่ง deploy build หน้าเว็บและส่ง Worker, static assets, Durable Object binding และ migration ไปพร้อมกัน Cloudflare จะคืน URL `workers.dev` ของบัญชีที่ login ใช้ URL ที่คำสั่งคืนมาจริง ดูขั้นตอนละเอียดและ custom domain ใน [docs/DEPLOY.md](docs/DEPLOY.md)

ไม่ต้องตั้ง Supabase, database URL หรือเซิร์ฟเวอร์ Node.js แยก ใช้ native WebSocket ของ Cloudflare แทน Socket.io เพื่อให้ห้อง/การจับเวลาทำงานบน Durable Objects โดยตรง

## การใช้งาน

| งาน | ทำที่ไหน |
| --- | --- |
| ชื่อทีม / Bo1, Bo3, Bo5, Custom / ทีมเริ่ม / สลับฝั่ง | สร้างห้องแข่ง หรือ แมตช์ใหม่ |
| แบน 0 ตัว, เพิ่ม/ลบ/ลาก/เลื่อน step | Rule Builder; ปุ่มลูกศรใช้บนมือถือและคีย์บอร์ดได้ |
| Timer, timeout random/skip/wait Admin, Global ban | ส่วนกฎและเวลา |
| Preset Bo1/Bo3, บันทึกส่วนตัว, import/export JSON | แถบ Preset; กฎส่วนตัวอยู่ใน browser นั้น |
| Undo, Reset, Skip, +30 วินาที, แก้กฎ, สลับฝั่ง | แผง Admin; ระบบลง log อัตโนมัติ ไม่ต้องกรอกเหตุผล |
| Search ชื่อ TH/EN, filter role | คลังตัวละครแยก Survivor / Hunter |
| Log ทั้งแมตช์, JSON, ภาพเกมปัจจุบัน | ปุ่มใต้ห้องดราฟต์ |
| ประวัติแมตช์ก่อนหน้า | Admin → ประวัติ → ดาวน์โหลด JSON (100 แมตช์ล่าสุดในรายการ) |
| กฎแยกเกม | Rule Builder → กฎที่กำลังแก้ → เลือกหมายเลขเกม |
| จุดเกิด / คะแนน | แผงที่แสดงหลังจบดราฟต์; คะแนนต้องยืนยันก่อนเตรียมตาถัดไป |
| คลังทีม / ผู้เล่น / รูป | หน้าแรกหรือ Admin → คลังทีม; เก็บใน browser และ import/export JSON |
| ภาษา | ปุ่ม TH/EN ด้านบน |
| OBS | Admin → ลิงก์เชิญ → OBS Browser Source |
| แผนที่ / โลโก้ / ชื่อผู้เล่น / ภาพเต็มตัว / W-D | Admin → หน้าถ่ายทอดสด → กดบันทึก |

**Bo1** มีเกมเดียว ปิด Global ban เสมอ และจบแมตช์ทันทีหลัง step สุดท้าย ไม่มีปุ่มเกมถัดไป

**ความหมายของเกม:** หนึ่งเกมในแอป = หนึ่งดราฟต์ Survivor 4 / Hunter 1 Admin บันทึกคะแนนจริงของแต่ละเกม; W/D สรุปจากคะแนนที่บันทึก Bo3/Bo5 คือจำนวนดราฟต์ที่กำหนด; ถ้ารายการแข่งขันนับครึ่งแรก/ครึ่งหลังแยกกัน ให้ใช้ Custom และกำหนดฝั่งให้ครบ ไม่มีการจบ Bo3 อัตโนมัติจากคะแนน 2–0

Preset “มาตรฐาน” ทั้งสองเป็น **กฎตัวอย่างที่แก้ได้ ไม่ใช่กฎการแข่งขันทางการ**

## Overlay OBS

ใช้ลิงก์ที่หน้า Admin สร้างให้ เช่นรูปแบบ:

```text
https://YOUR-WORKER/overlay/ROOM_ID?width=1920&scale=1&theme=dark&background=stage#token=SPECTATOR_TOKEN
```

เพิ่ม Browser Source ขนาด 1920 × 1080 ใน OBS แล้ววางลิงก์เต็ม ใช้ `background=stage` สำหรับฉาก The Manor หรือ `background=transparent` สำหรับฉากโปร่งใส; `width=600–1920`, `scale=0.4–2`, `theme=dark|light` ปรับได้ โดยตั้งขนาด Browser Source ให้พอกับขนาดหลัง scale ลิงก์ overlay ใช้สิทธิ์อ่านอย่างเดียวของผู้ชม หาก token ไม่ครบจะแสดงข้อผิดพลาด

## โครงสร้าง

| ที่อยู่ | หน้าที่ |
| --- | --- |
| `app/` | Next.js entry, fonts ในเครื่อง, ธีม responsive |
| `src/ui/DraftApp.tsx` | Landing, ห้อง 4 สิทธิ์, Admin, log/export และ OBS |
| `src/ui/BroadcastBoard.tsx`, `BroadcastEditor.tsx`, `broadcast.css` | เวทีผู้ชม/OBS และฟอร์ม Admin |
| `src/ui/RuleEditor.tsx` | ตั้งค่า match, data-driven Rule Builder และ presets |
| `src/client/` | WebSocket reconnect, request/ack/retry, HTTP helper |
| `src/shared/protocol.ts` | Zod contracts ของ API และ WebSocket |
| `src/domain/types.ts` | Room, Match, Game, Rules, Step, Character |
| `src/domain/engine.ts` | State machine บริสุทธิ์ ไม่มี I/O |
| `src/domain/schema.ts`, `validation.ts` | ตรวจ payload, ownership และความจุคลังข้ามเกม |
| `src/domain/planning.ts`, `selectors.ts` | Resolve ลำดับ, available pool, public/private views |
| `src/data/characters.json` | รายชื่อตัวละคร TH/EN, role tags, imagePath |
| `src/data/presets/` | กฎ Bo1 และ Bo3 แบบ JSON |
| `src/ui/AssetLibrary.tsx`, `CharacterArtwork.tsx`, `SpawnMap.tsx` | ภาพ 2D และแผนผังจุดเกิด |
| `src/ui/TournamentPanel.tsx`, `TeamLibrary.tsx` | จุดเกิด/คะแนน และคลังทีมในเบราว์เซอร์ |
| `src/data/maps.json`, `character-media.json` | ข้อมูลแมพและไฟล์ตัวละคร |
| `public/images/characters/` | ภาพ portrait และภาพเต็มตัวจริง 89 ตัวละคร |
| `worker/index.ts`, `security.ts` | HTTP, native WS, DO SQLite, auth, alarms, archives |
| `tests/` | 111 domain/asset unit tests |
| `tests-worker/` | integration tests บน Cloudflare runtime จำลอง |
| `scripts/dev.mjs` | เปิด Wrangler local server |
| `wrangler.jsonc` | Assets, DO binding/migration, creation rate limit |
| `docs/` | สถาปัตยกรรม, protocol, deploy, แหล่งข้อมูลและผลทดสอบ |

## เพิ่ม / เปลี่ยนตัวละคร

แก้ `src/data/characters.json` และวางภาพใน `public/images/` เช่น:

```json
{
  "id": "survivor-01",
  "name": { "en": "Gardener", "th": "ชาวสวน" },
  "side": "survivor",
  "roles": ["contain"],
  "imagePath": "/images/characters/survivor-01/portrait.png"
}
```

ห้ามใช้ id ซ้ำหรือเปลี่ยน id ตัวเดิมโดยไม่จำเป็น `roles` เป็น tags ที่แก้เองได้ คลังแนบมี 53 Survivor / 36 Hunter อ้างชื่อ EN จากหน้าเกมที่ตรวจเมื่อ 30 พ.ย. 2026; ชื่อไทยเป็นคำแสดงผลที่จัดทำสำหรับแอป และบทบาทเป็นการจัดหมวดเบื้องต้น ภาพตัวละครใช้ไฟล์จริงจากเว็บทางการ ดู [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md)

ถ้าต้องการเพิ่มภาพเต็มตัว ให้เพิ่มรายการตาม id ใน `src/data/character-media.json` และวางรูปใน `public/images/characters/` ส่วนแมพอยู่ใน `src/data/maps.json`

คลังถูก snapshot ตอนสร้างแมตช์ การแก้ JSON และ deploy ใหม่จะมีผลกับแมตช์ใหม่ ไม่เปลี่ยนข้อมูลในแมตช์ที่กำลังเล่น

## ข้อกำหนดการใช้งานระบบ

- `expectedRevision` และ `matchId` กันกดจากสถานะเก่า; `requestId` กัน Confirm ซ้ำหลัง reconnect
- Server ตรวจสิทธิ์, turn, ฝั่ง, ตัวซ้ำ, ban, global ban และ deadline ทุกคำสั่ง ไม่เชื่อเวลา/actor จาก client
- ตัวที่เลือกแต่ยังไม่ Confirm เห็นเฉพาะทีมที่เลือกและ Admin
- Timer ใช้ server deadline และ persistent DO alarm; เวลาบนหน้าจอเป็นเพียงการแสดงผล
- Skip สามารถทำให้ช่อง pick ว่างได้; default timeout จึงเป็น **รอ Admin**
- ลำดับที่ commit ไปแล้วแก้ย้อนหลังไม่ได้; Undo/Reset เป็นคำสั่งแยกที่ลง log
- Swap sides ทำได้ก่อนเกมมีรายการ commit; หากเริ่มเลือกแล้ว Reset ก่อน การสลับนี้มีผลเฉพาะเกมปัจจุบัน
- บัญชีผู้เล่นไม่มีระบบกู้ลิงก์ ถ้า Admin link หายต้องสร้างห้องใหม่; ไม่เก็บ raw token ใน DB
- Limit ปัจจุบัน: 100 WS ต่อห้อง, 120 commands/นาที/สิทธิ์, 300 authenticated requests/นาที/ห้อง, สร้าง 10 ห้อง/นาที/IP บน production
- ข้อมูลใน DO คงอยู่จนเจ้าของ deployment ลบ ไม่มี TTL อัตโนมัติ; export JSON เก็บก่อนเปลี่ยน namespace/migration

ดู [ผลทดสอบ](docs/TEST_RESULTS.md) และ [สถาปัตยกรรม](docs/ARCHITECTURE.md) ประกอบการตรวจรับ
