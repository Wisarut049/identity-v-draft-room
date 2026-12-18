# Deploy — Cloudflare Workers + Durable Objects

สำหรับ Windows และการอัปเดตเว็บเดิม อ่าน **[คู่มือทีละขั้น RUN_DEPLOY_TH.md](RUN_DEPLOY_TH.md)** ก่อน

## เตรียมบัญชี

ใช้บัญชี Cloudflare ของเจ้าของเว็บ และ Node.js 24.12+ ไม่ต้องซื้อโดเมน ใช้ URL workers.dev ที่ Cloudflare ออกให้ได้ การสร้างบัญชีและยอมรับข้อกำหนดบริการต้องดำเนินการโดยเจ้าของบัญชี

ตัวแอปใช้ SQLite-backed Durable Objects ให้ตรวจโควตาของแผนบัญชีที่หน้า Cloudflare ก่อนเปิดแข่งขันจริง: https://developers.cloudflare.com/durable-objects/platform/pricing/

## ติดตั้งและตรวจ

```bash
npm ci
npm run check
npm run test:worker
npm run build
npx wrangler deploy --dry-run --outdir .worker-build
```

`out/` คือ static frontend; Worker เป็นคนให้บริการ `/api/*`, `/room/*`, `/overlay/*` และตรวจ token ไม่ใช่ Next.js API routes จึงไม่ควรเอาเฉพาะ `out/` ไปวางบน static hosting แล้วคาดหวัง realtime

## เผยแพร่

```bash
npx wrangler login
npx wrangler whoami
npm run deploy
```

1. Login ผ่านหน้า Cloudflare ที่ CLI เปิดให้
2. หากมีหลายบัญชี ให้กำหนด `account_id` ที่เลือกจริงใน `wrangler.jsonc` หรือใช้ `CLOUDFLARE_ACCOUNT_ID`
3. ชื่อ Worker ตั้งต้น `identity-v-draft-room` เปลี่ยนได้ก่อน deploy ครั้งแรก
4. Wrangler สร้าง binding `ROOMS`, DO class `DraftRoom`, SQLite migration `v1`, assets และ rate limiter จาก config
5. ใช้ URL ที่ deploy คืนมา เปิดหน้าแรก → สร้าง Bo1 ด่วน → เปิดลิงก์ทีม/ผู้ชมจาก Admin
6. ตรวจ `/api/health` ต้องตอบ `ok: true` และลอง Confirm หนึ่งเทิร์นจากลิงก์ทีม

อัปเดตครั้งต่อไปใช้ `npm run deploy` ชื่อ Worker / class / migration เดิม ไม่ลบ migration v1 และไม่ใช้ `new_sqlite_classes` ซ้ำใน tag ใหม่โดยไม่ออกแบบ migration

## Custom domain

เมื่อ deploy ผ่านแล้ว ตั้ง Custom Domains ใน Cloudflare Worker → Settings → Domains & Routes ด้วยโดเมนที่คุณเป็นเจ้าของ แอปสร้าง invitation จาก origin ของคำขอ จึงรองรับ custom domain โดยไม่ต้องแก้ frontend base URL อย่าฝัง URL เก่าไว้ใน OBS หากย้ายโดเมน

## CI โดยไม่ login แบบโต้ตอบ

ตั้ง `CLOUDFLARE_ACCOUNT_ID` และ `CLOUDFLARE_API_TOKEN` ใน secret store ของ CI แล้วเรียก `npm ci`, checks และ `npm run deploy` ใช้ token จำกัดเฉพาะบัญชีและสิทธิ์ Workers ที่จำเป็น เก็บ token ใน secret store เท่านั้น ห้ามใส่ใน repository หรือส่งในแชต

## เก็บข้อมูลและความต่อเนื่อง

- หนึ่ง room = หนึ่ง Durable Object SQLite; source of truth คงอยู่หลัง WebSocket หลุด, isolate hibernate หรือ Worker restart
- WS attachment เก็บ role/version; reconnect ตรวจ token และส่ง snapshot ล่าสุด
- State, undo, acknowledgement receipt และ alarm เปลี่ยนใน storage transaction เดียว
- เมื่อสร้าง match ใหม่ในห้องเดิม เก็บเก่าใน archives; Admin ดาวน์โหลดได้จากประวัติ
- การเปลี่ยน Worker/namespace ไม่ย้ายข้อมูลห้องเดิมให้เอง ให้ export และวางแผน migration ก่อน
- หลัง deploy คลาสใหม่ Cloudflare อาจทยอยเปลี่ยน active objects; อย่าเปลี่ยน protocol/schema แบบเข้ากันไม่ได้กลางรายการแข่ง

## แก้ปัญหา

| อาการ | ตรวจ |
| --- | --- |
| หน้าแรกมีแต่ API ไม่ทำงาน | ต้อง deploy Worker + out + binding ทั้งชุด ไม่ใช่ Pages static เพียงอย่างเดียว |
| UNAUTHORIZED | เปิด invitation เต็มที่มี `#token=`; ห้ามใช้ roomId เปล่า |
| STALE_REVISION / MATCH_CHANGED | รอ sync ล่าสุดแล้วเลือกใหม่ อย่าส่ง command เก่าซ้ำด้วย requestId ใหม่ |
| RATE_LIMITED | รอหน้าต่าง 1 นาที ปิดแท็บซ้ำที่ส่งถี่ |
| หน้าใหม่ไม่เปลี่ยนตอน local | `npm run build` แล้ว refresh; `npm run dev` ใช้ไฟล์ export |
| npm ci / workerd มีปัญหา | ใช้ Node ตาม engines และ package-lock เดิม; Miniflare ถูก pin ให้ตรง Wrangler |

เอกสาร Cloudflare: https://developers.cloudflare.com/workers/wrangler/commands/ และ https://developers.cloudflare.com/durable-objects/

## อัปเดตจากรุ่นเดิมเป็นหน้าถ่ายทอดสด

1. สำรองโฟลเดอร์เดิม แล้วแตกไฟล์รุ่นใหม่ทับ source
2. ถ้าเคยเปลี่ยนชื่อ Worker, account_id, routes หรือ domain ให้คงค่าของคุณใน `wrangler.jsonc`
3. ไม่ลบหรือเปลี่ยน Durable Object class `DraftRoom`, binding `ROOMS` หรือ migration `v1`
4. ใน PowerShell ของโฟลเดอร์โปรเจกต์:

```powershell
npm ci --registry=https://registry.npmjs.org/ --fetch-retries=5 --maxsockets=3
npm run check
npm run test:worker
npm run deploy
```

ถ้า login เดิมยังใช้ได้ ไม่ต้อง `wrangler login` ซ้ำ ข้อมูล broadcast เป็นฟิลด์ optional บน Game จึงอ่านห้องเก่าที่ไม่มีฟิลด์นี้ได้ หลังอัปเดตให้รีเฟรช Admin / ทีม / ผู้ชม และ OBS Browser Source เพื่อโหลด frontend รุ่นเดียวกัน

เปิด Admin → หน้าถ่ายทอดสด → เลือกแมพจากคลัง / กรอกผู้เล่น / ภาพตัวละคร 2D → บันทึก จากนั้นคัดลอกลิงก์ OBS ใหม่จากเมนูลิงก์เชิญ

## ไฟล์ภาพในรุ่น 2026.12.04-r2

Archive รวมภาพตัวละครและแผนที่จริงใน `public/` ใช้ภาพ 2D ทุกตัว ไม่รวม GLB ที่ไม่ได้ใช้ ทุกไฟล์ผ่านการตรวจขนาดต่ำกว่า 25 MiB ไม่ต้องตั้ง R2

คง `wrangler.jsonc` ของ deployment เดิมและไม่เปลี่ยน migration การอัปเดตภาพใช้ stable character IDs จึงแสดงรูปใหม่ให้ห้องเก่าได้ด้วย ตรวจสิทธิ์การใช้ทรัพยากรประกอบการแข่งขันตาม `ASSET_CREDITS.md` โดยเฉพาะรูปแผนผังจาก BWIKI ที่ระบุไม่ให้ใช้เชิงพาณิชย์

## ชุดอัปเดตเวทีขนาดเล็ก (Stage Update)

`IdentityV_Stage_Update.zip` ใช้กับชุดเดิมที่มีภาพตัวละครและแมพครบ แตกไฟล์ภายในโฟลเดอร์ `identity-v-pick-ban` ไปทับโฟลเดอร์โปรเจกต์เดียวกัน แล้วรัน `npm run check` และ `npm run deploy` ถ้ายังใช้รุ่น placeholder ให้ใช้ `IdentityV_PickBan_Cloudflare.zip` ชุดเต็ม

การเปิดในเครื่องใช้ `npm run dev` ซึ่ง build ใหม่ก่อนเริ่ม Wrangler ต้องเห็นรุ่น **2026.12.04-r2** ในหน้าหลัก/แถบ Admin หลัง deploy รีเฟรช Admin/ผู้เล่น/ผู้ชมและ OBS แอนิเมชันปิดได้ด้วย `&motion=off` ก่อน `#token=` ส่วน `models` เดิมไม่มีผลแล้ว อ่าน docs/ROSTER_UPDATE.md
