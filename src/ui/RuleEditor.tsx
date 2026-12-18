"use client";
import { readTeams } from "./TeamLibrary";
import { localizeError } from "./messages";
import { presetSchema } from "../domain/schema";
import { requestId } from "../client/id";
import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Download, GripVertical, Plus, Save, Trash2, Upload } from "lucide-react";
import type { Character, MatchConfig, Preset, Rules, Side, Step, TeamId, TeamSelector } from "../domain/types";
import { exportPreset, importPreset, loadPreset } from "../domain/presets";
import { validateDefinition } from "../domain/validation";

export type Translate = (th: string, en: string) => string;
export function download(name: string, content: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement("a"); anchor.href = url; anchor.download = name; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
interface Props { initial: Preset; catalog: Character[]; t: Translate; rulesOnly?: boolean; submitLabel: string; busy: boolean; onSubmit: (preset: Preset, reason: string) => Promise<void> }

export default function RuleEditor({ initial, catalog, t, rulesOnly = false, submitLabel, busy, onSubmit }: Props) {
  const [preset, setPreset] = useState< Preset>(() => structuredClone(initial));
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Preset[]>(() => { try { const stored: unknown = JSON.parse(localStorage.getItem("manor-presets") ?? "[]"); return Array.isArray(stored) ? stored.filter(p => presetSchema.safeParse(p).success).slice(-20) : []; } catch { return []; } });
  const drag = useRef<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [profileGame, setProfileGame] = useState("base");
  const [savedTeams, setSavedTeams] = useState(readTeams);
  const { config } = preset;
  const rules = profileGame === "base" ? preset.rules : { ...preset.rules, ...(preset.rules.gameProfiles?.[profileGame] ?? {}) };
  const report = validateDefinition(config, preset.rules, catalog);
  const patchRules = (patch: Partial<Rules>) => setPreset(p => {
    if (profileGame === "base" || (!patch.steps && !patch.banCounts)) return { ...p, rules: { ...p.rules, ...patch } };
    const profile = p.rules.gameProfiles?.[profileGame] ?? { steps: p.rules.steps, banCounts: p.rules.banCounts };
    return { ...p, rules: { ...p.rules, gameProfiles: { ...p.rules.gameProfiles, [profileGame]: { ...profile, ...patch } } } };
  });
  const patchConfig = (patch: Partial<MatchConfig>) => { if (patch.gameCount) setProfileGame("base"); setPreset(p => ({ ...p, config: { ...p.config, ...patch }, rules: patch.gameCount ? { ...p.rules, gameProfiles: Object.fromEntries(Object.entries(p.rules.gameProfiles ?? {}).filter(([k]) => Number(k) <= patch.gameCount!)) } : p.rules })); };
  const steps = (items: Step[]) => patchRules({ steps: items, banCounts: { survivor: items.filter(s => s.action === "ban" && s.characterSide === "survivor").length, hunter: items.filter(s => s.action === "ban" && s.characterSide === "hunter").length } });
  const move = (from: number, to: number) => { if (to < 0 || to >= rules.steps.length) return; const items = [...rules.steps]; items.splice(to, 0, items.splice(from, 1)[0]!); steps(items); };
  const countBans = (side: Side, amount: number) => {
    const count = Math.max(0, Math.min(30, amount));
    let items = [...rules.steps];
    const targets = items.filter(step => step.action === "ban" && step.characterSide === side);
    if (count < targets.length) { const remove = new Set(targets.slice(count).map(step => step.id)); items = items.filter(step => !remove.has(step.id)); }
    for (let n = targets.length; n < count; n++) items.splice(Math.max(0, items.findIndex(s => s.action === "pick")), 0, { id: requestId(), team: side === "survivor" ? "starting" : "other", action: "ban", characterSide: side });
    steps(items);
  };
  const apply = (next: Preset) => { setPreset(rulesOnly ? { ...next, config } : next); setNote(""); setProfileGame("base"); };
  const setFormat = (format: MatchConfig["format"]) => {
    const gameCount = format === "Custom" ? config.gameCount : Number(format.slice(2));
    setProfileGame("base");
    setPreset(p => ({ ...p, config: { ...p.config, format, gameCount, sides: p.config.sides.mode === "manual" ? { mode: "manual", survivorTeams: Array.from({ length: gameCount }, (_, n) => p.config.sides.mode === "manual" ? p.config.sides.survivorTeams[n] ?? "A" : "A") } : p.config.sides }, rules: { ...p.rules, gameProfiles: Object.fromEntries(Object.entries(p.rules.gameProfiles ?? {}).filter(([k]) => Number(k) <= gameCount)), globalBan: { ...p.rules.globalBan, enabled: gameCount === 1 ? false : p.rules.globalBan.enabled } } }));
  };
  return <div className="rule-editor">
    <div className="preset-bar">
      <select aria-label={t("โหลดกฎสำเร็จรูป", "Load preset")} value="" onChange={e => { if (e.target.value.startsWith("saved-")) apply(saved[Number(e.target.value.slice(6))]!); else apply(loadPreset(e.target.value as "bo1" | "bo3")); }}><option value="" disabled>{t("โหลด Preset…", "Load a preset…")}</option><option value="bo1">Bo1 {t("มาตรฐาน", "Standard")}</option><option value="bo3">Bo3 {t("มาตรฐาน", "Standard")}</option>{saved.map((p, i) => <option key={i} value={`saved-${i}`}>{p.rules.name.th} · {p.config.format}</option>)}</select>
      <button className="icon-btn" title={t("นำเข้า JSON", "Import JSON")} onClick={() => file.current?.click()}><Upload size={17}/></button>
      <button className="icon-btn" title={t("ส่งออกกฎ JSON", "Export rules JSON")} onClick={() => { try { download(`${rules.id}.json`, exportPreset(preset, catalog)); } catch (e) { setNote(String(e)); } }}><Download size={17}/></button>
      <button className="small-btn" onClick={() => { if (!report.valid) { setNote(t("แก้กฎให้ถูกต้องก่อนบันทึก", "Fix rule errors before saving")); return; } const next = [...saved, structuredClone(preset)].slice(-20); localStorage.setItem("manor-presets", JSON.stringify(next)); setSaved(next); setNote(t("บันทึก Preset ในเบราว์เซอร์นี้แล้ว", "Preset saved in this browser")); }}><Save size={16}/>{t("บันทึก", "Save")}</button>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { if (f.size > 100000) throw new Error(t("ไฟล์ใหญ่เกิน 100 KB", "Maximum file size is 100 KB")); apply(importPreset(await f.text(), catalog)); } catch (error) { setNote(String(error)); } e.target.value = ""; }}/>
    </div>
    {!rulesOnly && <section className="editor-section"><h3><span>01</span>{t("ตั้งค่าแมตช์", "Match settings")}</h3>
      <div className="form-grid">{(["A", "B"] as TeamId[]).map(id => <label key={id}>{t("โหลดทีมจากคลัง", "Load saved team")} {id}<select value="" onFocus={() => setSavedTeams(readTeams())} onChange={e => { const team = savedTeams.find(team => team.id === e.target.value); if (team && !team.draft) patchConfig({ teams: { ...config.teams, [id]: { name: team.name, roster: structuredClone(team.roster) } } }); }}><option value="">{t("เลือกทีม…", "Choose a team…")}</option>{savedTeams.map(team => <option key={team.id} value={team.id} disabled={team.draft}>{team.name}{team.draft ? t(" · รายชื่อยังไม่ครบ", " · Incomplete roster") : ""}</option>)}</select></label>)}<label>{t("ชื่อทีม A", "Team A name")}<input maxLength={80} value={config.teams.A.name} onChange={e => patchConfig({ teams: { ...config.teams, A: { ...config.teams.A, name: e.target.value } } })}/></label><label>{t("ชื่อทีม B", "Team B name")}<input maxLength={80} value={config.teams.B.name} onChange={e => patchConfig({ teams: { ...config.teams, B: { ...config.teams.B, name: e.target.value } } })}/></label>
      <label>{t("รูปแบบ", "Format")}<select value={config.format} onChange={e => setFormat(e.target.value as MatchConfig["format"])}>{["Bo1", "Bo3", "Bo5", "Custom"].map(f => <option key={f}>{f}</option>)}</select></label>
      {config.format === "Custom" && <label>{t("จำนวนเกม", "Games")}<input type="number" min={1} max={99} value={config.gameCount} onChange={e => { const n = Math.max(1, Math.min(99, Number(e.target.value))); patchConfig({ gameCount: n, ...(config.sides.mode === "manual" ? { sides: { mode: "manual", survivorTeams: Array.from({ length: n }, (_, i) => config.sides.mode === "manual" ? config.sides.survivorTeams[i] ?? "A" : "A") } } : {}) }); }}/></label>}
      <label>{t("ทีมที่เริ่มก่อน", "Starting team")}<select value={config.startingTeam} onChange={e => patchConfig({ startingTeam: e.target.value as TeamId })}><option value="A">{config.teams.A.name}</option><option value="B">{config.teams.B.name}</option></select></label>
      <label>{t("การสลับฝั่ง", "Side rotation")}<select value={config.sides.mode} onChange={e => patchConfig({ sides: e.target.value === "alternate" ? { mode: "alternate", firstSurvivorTeam: "A" } : { mode: "manual", survivorTeams: Array(config.gameCount).fill("A") } })}><option value="alternate">{t("สลับทุกเกม", "Alternate each game")}</option><option value="manual">{t("กำหนดเอง", "Manual schedule")}</option></select></label>
      {config.sides.mode === "alternate" ? <label>{t("Survivor ในเกมแรก", "First game survivor team")}<select value={config.sides.firstSurvivorTeam} onChange={e => patchConfig({ sides: { mode: "alternate", firstSurvivorTeam: e.target.value as TeamId } })}><option value="A">{config.teams.A.name}</option><option value="B">{config.teams.B.name}</option></select></label> : <div className="manual-sides">{config.sides.survivorTeams.map((side, i) => <label key={i}>{t("เกม", "Game")} {i + 1} · Survivor<select value={side} onChange={e => { if (config.sides.mode === "manual") { const list = [...config.sides.survivorTeams]; list[i] = e.target.value as TeamId; patchConfig({ sides: { mode: "manual", survivorTeams: list } }); } }}><option value="A">A</option><option value="B">B</option></select></label>)}</div>}
      </div><label className="check-label"><input type="checkbox" checked={!!config.spawnSelection} onChange={e => patchConfig({ spawnSelection: e.target.checked })}/>{t("เลือกจุดเกิดหลังดราฟต์", "Select spawns after the draft")}</label><p className="muted fine">{t("1 เกม = Survivor 4 ตัว และ Hunter 1 ตัว · ต้องลงคะแนนก่อนเตรียมเกมถัดไป", "1 game = 4 survivors and 1 hunter. Record a score before preparing the next game.")}</p>
    </section>}
    <section className="editor-section"><div className="game-profile-picker"><label>{t("กฎที่กำลังแก้", "Editing rule profile")}<select value={profileGame} onChange={e => setProfileGame(e.target.value)}><option value="base">{t("ค่าเริ่มต้นทุกเกม", "Default for all games")}</option>{Array.from({ length: config.gameCount }, (_, i) => <option key={i} value={String(i + 1)}>{t("เกม", "Game")} {i + 1} {preset.rules.gameProfiles?.[String(i + 1)] ? "•" : ""}</option>)}</select></label>{profileGame !== "base" && <button className="small-btn" onClick={() => setPreset(p => { const profiles = { ...p.rules.gameProfiles }; delete profiles[profileGame]; return { ...p, rules: { ...p.rules, gameProfiles: profiles } }; })}>{t("ใช้กฎเริ่มต้น", "Use default rules")}</button>}<p className="fine muted">{t("จำนวนแบนและลำดับเทิร์นแยกรายเกมได้ · Timer และ Global ban ใช้ร่วมทั้งแมตช์", "Ban counts and turn sequences can differ by game. Timer and global bans apply match-wide.")}</p></div><h3><span>02</span>{t("กฎและเวลา", "Rules & timing")}</h3><div className="form-grid">
      <label>{t("ชื่อกฎ (TH)", "Rule name (TH)")}<input value={rules.name.th} onChange={e => patchRules({ name: { ...rules.name, th: e.target.value } })}/></label><label>{t("ชื่อกฎ (EN)", "Rule name (EN)")}<input value={rules.name.en} onChange={e => patchRules({ name: { ...rules.name, en: e.target.value } })}/></label>
      <label>{t("แบน Survivor", "Survivor bans")}<input type="number" min={0} max={30} value={rules.banCounts.survivor} onChange={e => countBans("survivor", Number(e.target.value))}/></label><label>{t("แบน Hunter", "Hunter bans")}<input type="number" min={0} max={30} value={rules.banCounts.hunter} onChange={e => countBans("hunter", Number(e.target.value))}/></label>
      <label className="check-label"><input type="checkbox" checked={rules.timer.enabled} onChange={e => patchRules({ timer: { ...rules.timer, enabled: e.target.checked } })}/>{t("เปิด Timer", "Enable timer")}</label><label>{t("วินาทีต่อเทิร์น", "Seconds per turn")}<input disabled={!rules.timer.enabled} type="number" min={1} max={3600} value={rules.timer.seconds} onChange={e => patchRules({ timer: { ...rules.timer, seconds: Number(e.target.value) } })}/></label>
      <label>{t("เมื่อหมดเวลา", "On timeout")}<select disabled={!rules.timer.enabled} value={rules.timer.onTimeout} onChange={e => patchRules({ timer: { ...rules.timer, onTimeout: e.target.value as Rules["timer"]["onTimeout"] } })}><option value="wait_admin">{t("รอ Admin", "Wait for Admin")}</option><option value="random">{t("สุ่มตัวละคร", "Random character")}</option><option value="skip">{t("ข้ามเทิร์น (ช่องเลือกจะว่าง)", "Skip turn (leaves an empty pick)")}</option></select></label>
      <label className="check-label"><input type="checkbox" disabled={config.gameCount === 1} checked={config.gameCount > 1 && rules.globalBan.enabled} onChange={e => patchRules({ globalBan: { ...rules.globalBan, enabled: e.target.checked } })}/>{t("Global ban ข้ามเกม", "Global bans across games")}</label>
      {rules.globalBan.enabled && config.gameCount > 1 && <><label className="check-label"><input type="checkbox" checked={rules.globalBan.carryPicks} onChange={e => patchRules({ globalBan: { ...rules.globalBan, carryPicks: e.target.checked } })}/>{t("สะสมตัวที่เลือก", "Carry picked characters")}</label><label className="check-label"><input type="checkbox" checked={rules.globalBan.carryBans} onChange={e => patchRules({ globalBan: { ...rules.globalBan, carryBans: e.target.checked } })}/>{t("สะสมตัวที่แบน", "Carry banned characters")}</label></>}
    </div></section>
    <section className="editor-section"><div className="section-heading"><h3><span>03</span>{t("ลำดับเทิร์น", "Turn sequence")}</h3><button className="small-btn" onClick={() => steps([...rules.steps, { id: requestId(), team: "starting", action: "ban", characterSide: "survivor" }])}><Plus size={15}/>{t("เพิ่ม Step", "Add step")}</button></div><p className="muted fine">{t("ลากเพื่อจัดลำดับ หรือใช้ปุ่มลูกศร · Pick ต้องเป็นฝั่งของทีมนั้น", "Drag to reorder, or use the arrows. Teams must pick their own side.")}</p>
      <div className="steps-list">{rules.steps.map((step, i) => <div className="step-row" key={step.id} draggable onDragStart={() => { drag.current = i; }} onDragOver={e => e.preventDefault()} onDrop={() => { if (drag.current !== null) move(drag.current, i); drag.current = null; }}><GripVertical size={16} className="muted"/><span className="step-number">{String(i + 1).padStart(2, "0")}</span>
        <select aria-label={`Step ${i + 1} team`} value={step.team} onChange={e => steps(rules.steps.map((s, n) => n === i ? { ...s, team: e.target.value as TeamSelector } : s))}>{[["starting", t("ทีมเริ่มก่อน", "Starting team")], ["other", t("อีกทีม", "Other team")], ["survivor", "Survivor team"], ["hunter", "Hunter team"], ["A", "Team A"], ["B", "Team B"]].map(([v, label]) => <option value={v} key={v}>{label}</option>)}</select>
        <select aria-label={`Step ${i + 1} action`} value={step.action} onChange={e => steps(rules.steps.map((s, n) => n === i ? { ...s, action: e.target.value as "ban" | "pick" } : s))}><option value="ban">Ban</option><option value="pick">Pick</option></select>
        <select aria-label={`Step ${i + 1} side`} value={step.characterSide} onChange={e => steps(rules.steps.map((s, n) => n === i ? { ...s, characterSide: e.target.value as Side } : s))}><option value="survivor">Survivor</option><option value="hunter">Hunter</option></select>
        <div className="step-actions"><button className="icon-btn" disabled={i === 0} aria-label={`Move step ${i + 1} up`} onClick={() => move(i, i - 1)}><ArrowUp size={14}/></button><button className="icon-btn" disabled={i === rules.steps.length - 1} aria-label={`Move step ${i + 1} down`} onClick={() => move(i, i + 1)}><ArrowDown size={14}/></button><button className="icon-btn danger" aria-label={`Delete step ${i + 1}`} onClick={() => steps(rules.steps.filter((_, n) => i !== n))}><Trash2 size={14}/></button></div>
      </div>)}</div>
    </section>
    {report.errors.length > 0 && <div className="validation error"><strong>{t("ต้องแก้กฎก่อนเริ่ม", "Fix these rules before starting")}</strong>{report.errors.slice(0, 6).map((e, i) => <p key={i}>{t(localizeError(e, "th"), e.message)}</p>)}</div>}
    {report.warnings.map((warning, i) => <p className="validation warning" key={i}>{warning.code === "SKIPPED_PICK" ? t("การข้ามเทิร์นเลือกอาจทำให้ทีมมีตัวละครไม่ครบ", "Skipping a pick can leave a lineup incomplete") : t(localizeError(warning, "th"), warning.message)}</p>)}
    {note && <p className="validation">{note}</p>}
    <div className="editor-footer"><span className={report.valid ? "valid-text" : "muted"}>{report.valid ? t("✓ กฎผ่านการตรวจสอบ", "✓ Rules validated") : t("กฎยังไม่พร้อม", "Rules need attention")}</span><button className="primary-btn" disabled={!report.valid || busy} onClick={async () => { try { await onSubmit(preset, "Referee updated match rules"); } catch (e) { setNote(String(e)); } }}>{busy ? t("กำลังบันทึก…", "Saving…") : submitLabel}</button></div>
  </div>;
}
