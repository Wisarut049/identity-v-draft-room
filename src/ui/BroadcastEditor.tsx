"use client";
import TeamRosterFields from "./TeamRosterFields";
import { useState } from "react";
import { Check, Image as ImageIcon, MonitorPlay } from "lucide-react";
import { broadcastSchema } from "../domain/schema";
import { defaultBroadcast } from "../domain/broadcast";
import type { BroadcastSettings, Game, Locale, PublicMatch, TeamId } from "../domain/types";
import BroadcastBoard, { BroadcastImage } from "./BroadcastBoard";
import { MapGallery } from "./AssetLibrary";
import { artworkPath, characterMedia } from "./media";
import type { Translate } from "./RuleEditor";

export default function BroadcastEditor({ match, game, locale, t, busy, save }: {
  match: PublicMatch; game: Game; locale: Locale; t: Translate; busy: boolean;
  save: (settings: BroadcastSettings, reason: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState(() => ({ ...structuredClone(game.broadcast ?? defaultBroadcast()), renderMode: "artwork" as const }));
  const [characterId, setCharacterId] = useState(match.catalog[0]?.id ?? "");
  const [error, setError] = useState("");
  const set = <K extends keyof BroadcastSettings>(key: K, data: BroadcastSettings[K]) => setValue(v => ({ ...v, [key]: data }));
  const teamSet = (team: TeamId, field: string, data: unknown) => setValue(v => ({ ...v, teams: { ...v.teams, [team]: { ...v.teams[team], [field]: data } } }));
  const parsed = broadcastSchema.safeParse(value);
  const imageField = (label: string, src: string, change: (v: string) => void) => <label>{label}<input type="text" value={src} maxLength={500} placeholder="/images/…  /  https://…" onChange={e => change(e.target.value)}/></label>;
  return <div className="broadcast-editor">
    <p className="muted">{t("ปรับหน้าผู้ชมและ OBS ของเกมนี้ ข้อมูลจะเผยแพร่เมื่อกดบันทึก", "Configure this game's spectator and OBS screens. Changes go live when saved.")}</p>
    <p className="fine muted">{t("ภาพตัวละคร 2D พร้อมแอนิเมชันตอนล็อก · ฮันกลางตอนดราฟต์ · ภาพรวมฮันครึ่งขวา", "2D artwork with lock animations · Hunter centered during draft · Hunter on right half of lineup")}</p><div className="broadcast-preview"><BroadcastBoard match={match} game={game} locale={locale} seconds={null} preview={value}/></div>
    <section className="editor-section"><h3><MonitorPlay size={18}/>{t("รายการและแผนที่", "Event & map")}</h3><div className="form-grid">
      <label>{t("ชื่อรายการ", "Event name")}<input value={value.eventName} maxLength={100} onChange={e => set("eventName", e.target.value)}/></label>
      <label>{t("รอบการแข่งขัน / ข้อความหัวจอ", "Round / header text")}<input value={value.roundLabel} maxLength={60} onChange={e => set("roundLabel", e.target.value)} placeholder={t("เช่น รอบชิงชนะเลิศ", "e.g. GRAND FINAL")}/></label>
      {imageField(t("ภาพฉากหลัง (เว้นว่างเพื่อใช้ฉาก The Manor)", "Background (leave blank for The Manor)"), value.backgroundPath, v => set("backgroundPath", v))}
      <label className="check-label"><input type="checkbox" checked={value.showScores} onChange={e => set("showScores", e.target.checked)}/>{t("แสดงสกอร์ W / D ที่กรอกเอง", "Show referee-entered W / D")}</label>
    </div><MapGallery locale={locale} selectedId={value.mapId} onSelect={map => setValue(v => ({ ...v, mapId: map.id, mapName: map.name.en, mapImagePath: map.scenePath }))}/><details><summary>{t("ตั้งชื่อหรือรูปแมพเอง", "Custom map title or image")}</summary><div className="form-grid"><label>{t("ชื่อแผนที่", "Map name")}<input value={value.mapName} maxLength={80} onChange={e => setValue(v => { const next = { ...v, mapName: e.target.value }; delete next.mapId; return next; })}/></label>{imageField(t("รูปแผนที่", "Map image"), value.mapImagePath, v => set("mapImagePath", v))}</div></details><p className="fine muted">{t("ชื่อแผนที่และสกอร์ใช้แสดงผลเท่านั้น ไม่เปลี่ยนกฎหรือผลการแข่งขันโดยอัตโนมัติ", "Map labels and scores are display metadata. They do not change draft rules or determine match results.")}</p></section>
    <p className="fine muted">{t("รายชื่อด้านล่างเป็นตัวเลือกเท่านั้น เมื่อดราฟต์เสร็จให้จับคู่ผู้เล่นกับตัวละครในแผงเลือกผู้เล่น ชื่อที่ยืนยันแล้วเปลี่ยนได้จากปุ่มเปิดแก้ผู้เล่นใหม่", "These names supply roster suggestions. Assign each player to a character after the draft; use Reopen assignments to change confirmed names.")}</p>
    {(["A", "B"] as TeamId[]).map(id => <section className="editor-section" key={id}><h3><span>{id}</span>{match.config.teams[id].name} · {game.sides.survivor === id ? "SURVIVORS" : "HUNTER"}</h3><div className="form-grid">
      {imageField(t("โลโก้ทีม", "Team logo"), value.teams[id].logoPath, v => teamSet(id, "logoPath", v))}
      <div className="score-inputs"><label>W<input type="number" min={0} max={99} value={value.teams[id].wins} onChange={e => teamSet(id, "wins", Number(e.target.value))}/></label><label>D<input type="number" min={0} max={99} value={value.teams[id].draws} onChange={e => teamSet(id, "draws", Number(e.target.value))}/></label></div>
    </div><TeamRosterFields roster={value.teams[id]} locale={locale} onChange={roster=>setValue(v=>({...v,teams:{...v.teams,[id]:roster}}))}/></section>)}
    <section className="editor-section"><h3><ImageIcon size={18}/>{t("ภาพตัวละครบนเวที", "Character stage artwork")}</h3><p className="fine muted">{t("มีภาพเต็มตัว 2D ในคลังแล้วทุกตัว ใส่ลิงก์ที่นี่เมื่อต้องการใช้ภาพของคุณแทน หมายเลข Survivor เรียงตามลำดับที่ล็อก", "Every character uses built-in 2D artwork. An optional PNG/WebP override replaces that image. Survivor numbers follow pick order.")}</p><div className="art-editor-row"><label>{t("ตัวละคร", "Character")}<select value={characterId} onChange={e => setCharacterId(e.target.value)}>{match.catalog.map(c => <option key={c.id} value={c.id}>{c.side === "hunter" ? "H" : "S"} · {c.name[locale]}</option>)}</select></label>{imageField(t("ภาพเต็มตัว", "Full-body artwork"), value.characterArt[characterId] ?? "", src => { const art = { ...value.characterArt }; if (src) art[characterId] = src; else delete art[characterId]; set("characterArt", art); })}<div className="art-preview"><BroadcastImage src={value.characterArt[characterId] || characterMedia[characterId]?.artworkPath || (match.catalog.find(c => c.id === characterId) ? artworkPath(match.catalog.find(c => c.id === characterId)!) : "")} fallback={<ImageIcon size={32}/>}/></div></div><p className="fine muted">{t("รูปใช้ลิงก์ HTTPS ที่เปิดดูได้ หรือไฟล์ใน public/images ของโปรเจกต์ ภาพภายนอกต้องอนุญาต CORS หากต้องการ Export PNG", "Use public HTTPS image URLs or files in public/images. External images must allow CORS for PNG export.")}</p></section>
    {!parsed.success && <p className="validation error">{t("ตรวจสอบค่าที่กรอก: ", "Check the fields: ")}{parsed.error.issues.map(i => i.path.join(".")).join(", ")}</p>}
    {error && <p className="validation error">{error}</p>}
    <div className="editor-footer"><span className="fine muted">{t("ทุกคนเห็นการแก้ไขพร้อมกันหลังเซิร์ฟเวอร์ยืนยัน", "Updates appear on every screen after server confirmation.")}</span><button className="primary-btn" disabled={busy || !parsed.success} onClick={async () => { if (!parsed.success) return; setError(""); if (!await save(parsed.data, "Referee updated broadcast settings")) setError(t("ยังบันทึกไม่ได้ ตรวจการเชื่อมต่อแล้วลองใหม่", "Could not save. Check your connection and try again.")); }}><Check size={16}/>{t("บันทึกหน้าถ่ายทอดสด", "Save broadcast")}</button></div>
  </div>;
}
