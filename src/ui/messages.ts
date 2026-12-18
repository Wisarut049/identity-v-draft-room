import type { Locale } from "../domain/types";
const thai: Record<string, string> = {
  SCORE_REQUIRED: "ลงคะแนนเกมนี้ก่อนเตรียมเกมหรือแมตช์ถัดไป", SCORE_LOCKED: "Undo คะแนนก่อนแก้ผู้เล่นหรือจุดเกิด",
  INVALID_BATCH: "เลือกได้เฉพาะชุดเทิร์นต่อเนื่องเดียวกัน และห้ามเลือกตัวซ้ำ", DRAFT_INCOMPLETE: "เลือก/แบนตัวละครให้เสร็จก่อน",
  SPAWN_INCOMPLETE: "วางและล็อกจุดเกิดให้ครบก่อน", SPAWN_MAP_REQUIRED: "รอ Admin เลือกแผนที่สำหรับจุดเกิด",
  NO_SPAWN_TURN: "ยังไม่ได้เปิดเลือกจุดเกิด หรือจุดเกิดล็อกแล้ว", SPAWNS_LOCKED: "ทีมนี้ล็อกจุดเกิดแล้ว",
  INVALID_SPAWN_ZONE: "ไม่มีเขตนี้ในแผนที่ที่เลือก กรุณาเลือกใหม่", SPAWN_OCCUPIED: "ช่องจุดเกิดนี้มีตัวละครอื่นอยู่แล้ว", INVALID_FLOOR: "ไม่พบชั้นที่เลือกในแผนที่นี้",
  NOT_PICKED: "ต้องเป็นตัวละครที่ล็อกเลือกไว้ในเกมนี้", SPAWN_MAP_LOCKED: "เปลี่ยนแมพในแผงจุดเกิดเพื่อรีเซ็ตตำแหน่งพร้อมกัน",
  PROFILE_GAME: "โปรไฟล์กฎมีเกมเกินจำนวนที่กำหนด",
  UNAUTHORIZED: "ลิงก์ไม่มีสิทธิ์หรือ token ไม่ถูกต้อง กรุณาใช้ลิงก์เต็มจาก Admin",
  NOT_FOUND: "ไม่พบห้องหรือแมตช์นี้", FORBIDDEN: "สิทธิ์ของคุณทำรายการนี้ไม่ได้",
  WRONG_TURN: "ยังไม่ถึงเทิร์นของทีมคุณ", WRONG_CHARACTER_SIDE: "ตัวละครอยู่คนละฝั่งกับเทิร์นนี้",
  PLAYER_NOT_ELIGIBLE: "เลือกผู้เล่นหลักหรือสำรองจากฝั่งนี้เท่านั้น โค้ชลงเล่นไม่ได้",
  PLAYERS_INCOMPLETE: "ให้ทั้งสองทีมยืนยันผู้เล่นก่อนเลือกจุดเกิดหรือลงคะแนน", PLAYERS_LOCKED: "ยืนยันผู้เล่นแล้ว ให้ Admin เปิดแก้ผู้เล่นใหม่", PLAYER_ASSIGNMENT_INVALID: "ต้องระบุชื่อให้ครบทุกตัวละครของทีมที่เลือกไว้", DUPLICATE_PLAYER: "ชื่อผู้เล่นในทีมต้องไม่ซ้ำกัน",
  CHARACTER_UNAVAILABLE: "ตัวละครนี้ถูกแบนหรือเลือกไปแล้ว", UNKNOWN_CHARACTER: "ไม่พบตัวละครนี้ในคลัง",
  TURN_EXPIRED: "หมดเวลาเทิร์นนี้แล้ว รอ Admin หรือผลจากเซิร์ฟเวอร์",
  AWAITING_ADMIN: "เทิร์นนี้กำลังรอ Admin", STALE_REVISION: "สถานะเปลี่ยนแล้ว รอข้อมูลล่าสุดแล้วลองใหม่",
  MATCH_CHANGED: "Admin เริ่มแมตช์ใหม่แล้ว กรุณารอข้อมูลล่าสุด", MATCH_FINISHED: "แมตช์นี้จบดราฟต์แล้ว",
  GAME_CHANGED: "เกมเปลี่ยนแล้ว กรุณาเปิดหน้าตั้งค่าถ่ายทอดสดใหม่",
  NOTHING_TO_UNDO: "ไม่มีรายการที่ย้อนกลับได้", NO_ACTIVE_TURN: "ยังไม่มีเทิร์นที่ทำงานอยู่",
  NO_SELECTION: "เลือกตัวละครก่อนกดยืนยัน", SIDES_LOCKED: "มีรายการที่ล็อกแล้ว ต้องรีเซ็ตเกมก่อนสลับฝั่ง",
  TIMER_DISABLED: "กฎนี้ปิดการจับเวลาไว้", RATE_LIMITED: "ส่งคำขอถี่เกินไป กรุณารอสักครู่",
  ROOM_FULL: "ห้องนี้มีการเชื่อมต่อครบ 100 หน้าจอแล้ว", INVALID_RULES: "กฎไม่ผ่านการตรวจสอบ ดูรายละเอียดด้านล่าง",
  INVALID_INPUT: "ข้อมูลไม่ถูกต้อง ตรวจค่าที่กรอก", INVALID_JSON: "ไฟล์ JSON ไม่ถูกต้อง",
  PAYLOAD_TOO_LARGE: "ข้อมูลที่ส่งมีขนาดใหญ่เกินกำหนด", INVALID_TRANSITION: "ทำรายการนี้ไม่ได้ในสถานะปัจจุบัน",
  FORMAT_COUNT: "จำนวนเกมไม่ตรงกับรูปแบบ Bo1 / Bo3 / Bo5", SIDE_SCHEDULE: "ต้องกำหนดฝั่ง Survivor ให้ครบทุกเกม",
  DUPLICATE_CHARACTER_ID: "มี id ตัวละครซ้ำ", DUPLICATE_STEP_ID: "มี id ของ step ซ้ำ",
  PICK_COUNT: "ต้องมี step เลือก Survivor 4 ครั้ง และ Hunter 1 ครั้ง", BAN_COUNT: "จำนวน step แบนไม่ตรงกับจำนวนแบนที่ตั้งไว้",
  PICK_OWNERSHIP: "ทีมใน step ต้องเลือกตัวละครฝั่งที่ทีมเล่นอยู่", COMPLETED_PREFIX: "แก้ step ที่ทำไปแล้วไม่ได้ ต้อง Undo หรือ Reset ก่อน",
  GLOBAL_CONFLICT: "Global ban ใหม่ขัดกับตัวละครที่ล็อกไว้แล้ว", POOL_EXHAUSTED: "ตัวละครในคลังไม่พอสำหรับแบนและเลือกให้ครบทุกเกม",
  GLOBAL_BAN_IGNORED: "แมตช์เกมเดียวปิด Global ban เสมอ", SKIPPED_PICK: "การข้ามเทิร์นเลือกอาจทำให้ตัวละครไม่ครบทีม",
  SCHEMA: "ค่าที่กรอกไม่ตรงรูปแบบหรือเกินช่วงที่อนุญาต", INTERNAL_ERROR: "เซิร์ฟเวอร์มีข้อผิดพลาด กรุณาลองเชื่อมต่อใหม่",
  REQUEST_ID_REUSED: "คำขอนี้ใช้รหัสซ้ำกับรายการอื่น กรุณาลองใหม่",
};
export function localizeError(error: { code: string; message: string; path?: string }, locale: Locale): string {
  if (locale !== "th") return error.message;
  return (thai[error.code] ?? error.message) + (error.path ? ` (${error.path})` : "");
}
