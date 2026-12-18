> Historical checkpoint: this document describes the original Step 1 delivery. Current status is in README.md and TEST_RESULTS.md.

# ตรวจรับขั้นที่ 1 — Pick/Ban System

## ทำแล้ว

- TypeScript types ครบ Room, Match, Game, Rules, Step, Character และ events/commands
- Pure immutable reducer พร้อม runtime validation ที่อ่านลำดับจาก JSON
- Select + Confirm, ตรวจเทิร์น/ฝั่ง/ตัวซ้ำ/แบน, revision guard
- Bo1 จบในเกมเดียว ปิด global ban โดยบังคับ; Bo3/Bo5/Custom และ side schedule
- Ban 0, global carry picks/bans, ประเมิน pool ทุกเกม
- Timer off/random/skip/wait_admin และเวลาจาก server context
- Domain actions ของ Admin: Undo, Reset, Skip, Add time, Edit rules, Set sides, Lock override
- Audit ที่ไม่ถูกลบตาม Undo/Reset และ public snapshots ที่ไม่เผย secrets
- JSON preset 2 ชุด พร้อม import/export และคลัง placeholder 48 รายการ
- Unit tests, TypeScript strict check, demo และคู่มือรัน

## นโยบายที่เลือกในขั้นนี้

| เรื่อง | พฤติกรรม |
| --- | --- |
| หนึ่งเกม | draft 4 Survivor + 1 Hunter ไม่รวมครึ่งเกม/ผลการแข่งขันจริง |
| Bo3/Bo5 | จำนวน draft ตาม config; ยังไม่ตัดจบตามคะแนน |
| จำนวนแบน | นับตาม target side ทั้งเกม |
| Default timer | 45 วินาที แล้วรอ Admin |
| Skip pick | ช่องว่างที่มี skipped record |
| Global ban Bo3 ตัวอย่าง | pick เดิมของทั้งสองทีมใช้ซ้ำไม่ได้; ban เก่าไม่สะสม |
| สลับฝั่งโดย Admin | ก่อน commit แรก; หลังจากนั้นต้อง Reset ก่อน |
| แก้กฎ | Admin พร้อม reason; ห้ามเขียน step ที่ทำแล้วทับ |
| Preset/ตัวละคร | เป็นข้อมูลตัวอย่าง ไม่ใช่กฎทางการหรือรายชื่อจริง |

## ยังไม่ได้ทำ — รอยืนยันตามลำดับ

2. Node.js server, ลิงก์ token 4 สิทธิ์, Socket.io, persistence และ reconnect จริง
3. หน้า Admin ตั้งค่า Match และ Rule Builder แบบลากสลับ พร้อมบันทึก preset
4. หน้าทีมและผู้ชม responsive, search/filter, ไทย/อังกฤษ
5. OBS overlay โปร่งใสและ query options
6. หน้า log, export ภาพ/JSON ของ match, animation และ polish UI

**ขอให้ยืนยันขั้นที่ 1 ก่อนเริ่มขั้นที่ 2** หากต้องการเปลี่ยนความหมายของเกม, global ban หรือ skip สามารถปรับแกนและ tests ในขั้นนี้ก่อนต่อ server ได้
