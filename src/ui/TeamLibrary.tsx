"use client";
import { useEffect, useRef, useState } from 'react';
import { rosterEntrySchema } from '../domain/schema';
import { defaultBroadcast } from '../domain/broadcast';
import type { Locale } from '../domain/types';
import { editorMembers, normalizedName, starterSlot, withMembers } from '../domain/roster';
import { deleteTeam, importTeams, loadTeams, saveTeam, TEAM_LIBRARY_KEY } from '../client/team-library';
import type { SavedTeam } from '../client/team-library';
import { requestId } from '../client/id';
import TeamRosterFields, { memberLabel } from './TeamRosterFields';
import { download } from './RuleEditor';
import { BroadcastImage } from './BroadcastBoard';
export { readTeams } from '../client/team-library';
export type { SavedTeam } from '../client/team-library';
const emptyTeam = (): SavedTeam => ({ id: requestId(), name: '', roster: defaultBroadcast().teams.A });

export default function TeamLibrary({ locale }: { locale: Locale }) {
  const t = (th: string, en: string) => locale === 'th' ? th : en;
  const initial = () => { try { return { teams: typeof window === 'undefined' ? [] : loadTeams(localStorage), blocked: false }; } catch { return { teams: [] as SavedTeam[], blocked: true }; } };
  const [library, setLibrary] = useState(initial);
  const [value, setValue] = useState<SavedTeam>(emptyTeam);
  const [note, setNote] = useState(''), [error, setError] = useState(''), [search, setSearch] = useState('');
  const [remove, setRemove] = useState('');
  const drafts = useRef(new Map<string, SavedTeam>());
  const form = useRef<HTMLFormElement>(null), nameInput = useRef<HTMLInputElement>(null), upload = useRef<HTMLInputElement>(null);
  const candidate = { id: value.id, name: value.name, roster: withMembers(value.roster, editorMembers(value.roster)) };
  const report = rosterEntrySchema.safeParse(candidate);
  const members = editorMembers(value.roster), filled = members.filter(m => m.name.trim()).length;
  const missing = members.filter(m => starterSlot(m.slot) && !m.name.trim());
  const names = members.map(m => normalizedName(m.name)).filter(Boolean);
  const duplicate = new Set(names).size !== names.length;
  const invalid = report.success ? [] : report.error.issues;
  const saved = library.teams.find(team => team.id === value.id);
  const dirty = !saved || JSON.stringify({ name: value.name, roster: value.roster }) !== JSON.stringify({ name: saved.name, roster: saved.roster });
  const focusName = () => requestAnimationFrame(() => { nameInput.current?.focus(); nameInput.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  const choose = (team: SavedTeam) => {
    drafts.current.set(value.id, structuredClone(value));
    setValue(structuredClone(drafts.current.get(team.id) ?? team)); setRemove(''); setNote(''); setError(''); focusName();
  };
  const add = () => { choose(emptyTeam()); setSearch(''); };
  useEffect(() => {
    const refresh = (e: StorageEvent) => { if (e.key === TEAM_LIBRARY_KEY) setLibrary(initial()); };
    window.addEventListener('storage', refresh); return () => window.removeEventListener('storage', refresh);
  }, []);
  const save = (another = false) => {
    setError('');
    if (!value.name.trim()) { setError(t('ใส่ชื่อทีมก่อนบันทึก', 'Enter a team name first')); focusName(); return; }
    const imageError = invalid.find(i => i.path.some(p => /photo|logo/i.test(String(p))));
    if (imageError) {
      const at = imageError.path.indexOf('members'), index = Number(imageError.path[at + 1]);
      const member = at >= 0 ? candidate.roster.members?.[index] : undefined;
      const label = member ? memberLabel(member.slot, locale) : t('โลโก้ทีม', 'Team logo');
      setError(`${label}: ${t('ใช้ลิงก์ HTTPS หรือ /images/ หรือเว้นว่างไว้ก่อน', 'Use HTTPS or /images/, or leave blank for now')}`);
      const input = form.current?.querySelector<HTMLInputElement>(member ? `[data-photo-slot="${member.slot}"]` : '[data-team-logo]');
      if (input) { const details = input.closest('details'); if (details) details.open = true; input.focus(); input.scrollIntoView({block:'center',behavior:'smooth'}); }
      return;
    }
    try {
      const result = saveTeam(localStorage, value);
      setLibrary({ teams: result.teams, blocked: false }); drafts.current.delete(value.id);
      setNote(`${t('บันทึก', 'Saved')} ${result.team.name}${result.team.draft ? t(' เป็นร่างแล้ว · กลับมาเติมรายชื่อได้', ' as a draft · complete the roster later') : t(' แล้ว · พร้อมเลือกเข้าห้องแข่ง', ' · ready for a match')}`);
      if (another) { setValue(emptyTeam()); setSearch(''); focusName(); } else setValue(result.team);
    } catch (err) {
      setError(err instanceof DOMException && err.name === 'QuotaExceededError' ? t('พื้นที่บันทึกของเบราว์เซอร์เต็ม ข้อมูลเดิมยังอยู่ ส่งออก JSON เพื่อสำรองก่อน', 'Browser storage is full. Existing teams are unchanged; export a backup.') : t('ยังบันทึกไม่ได้ ข้อมูลเดิมไม่ถูกทับ ลองส่งออกข้อมูลสำรองแล้วเปิดหน้านี้ใหม่', 'Could not save. Existing data was not overwritten; export a backup and reopen this page.'));
    }
  };
  return <div className="team-library">
    <div className="library-top"><div><h3>{t('ทีมและผู้เล่น', 'Teams & players')}</h3><p>{t('บันทึกชื่อทีมไว้ก่อนได้ เติมสมาชิกให้ครบก่อนนำไปแข่ง', 'Save a team first. Complete its roster before using it in a match.')}</p></div><button className="primary-btn" type="button" onClick={add}>＋ {t('เพิ่มทีม', 'Add team')}</button></div>
    {library.blocked && <div className="validation error" role="alert">{t('อ่านข้อมูลทีมเดิมไม่ได้ ระบบหยุดการเขียนเพื่อรักษาข้อมูลของคุณ กดส่งออกเพื่อสำรองข้อมูลเดิมก่อน', 'Existing team data could not be read. Writes are blocked to protect it; export the original data first.')}</div>}
    <div className="library-tools"><label className="library-search"><span>{t('ค้นหาทีม', 'Search teams')}</span><input type="search" value={search} placeholder={t('พิมพ์ชื่อทีม…', 'Team name…')} onChange={e=>setSearch(e.target.value)}/></label><span className="library-count">{library.teams.length} {t('ทีม', 'teams')}</span><button className="small-btn" type="button" onClick={() => { try { download('team-library.json', localStorage.getItem(TEAM_LIBRARY_KEY) ?? '{"schemaVersion":1,"teams":[]}'); } catch { setError(t('อ่านข้อมูลสำรองไม่ได้','Could not read the backup')); } }}>{t('ส่งออก JSON', 'Export JSON')}</button><button className="small-btn" type="button" disabled={library.blocked} onClick={()=>upload.current?.click()}>{t('นำเข้า JSON', 'Import JSON')}</button><input ref={upload} hidden type="file" accept="application/json,.json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>2_000_000)throw new Error();const teams=importTeams(localStorage,JSON.parse(await file.text()));setLibrary({teams,blocked:false});setNote(t('นำเข้าทีมแล้ว','Teams imported'));setError('');}catch{setError(t('นำเข้าไม่ได้ ตรวจไฟล์ JSON (ไม่เกิน 2 MB) ข้อมูลเดิมยังอยู่','Import failed. Check the JSON file (up to 2 MB); existing teams are unchanged.'));}e.target.value='';}}/></div>
    <div className="saved-teams" aria-label={t('ทีมที่บันทึกไว้','Saved teams')}>{library.teams.filter(team=>team.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(team=><button type="button" aria-pressed={team.id===value.id} className={`saved-team ${team.id===value.id?'selected':''}`} key={team.id} onClick={()=>choose(team)}><span className="team-logo"><BroadcastImage src={team.roster.logoPath} fallback={<span>◇</span>}/></span><span><strong>{team.name}</strong><small>{team.draft?t('ร่าง · เติมรายชื่อ','Draft · complete roster'):!team.roster.members?t('ข้อมูลรุ่นเดิม','Legacy roster'):t('พร้อมใช้','Ready')} · {editorMembers(team.roster).filter(m=>m.name.trim()).length}/8</small></span></button>)}</div>
    {search && !library.teams.some(team=>team.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())) && <p className="muted">{t('ไม่พบทีมที่ค้นหา','No teams match your search')}</p>}
    <form ref={form} noValidate onSubmit={e=>{e.preventDefault();save();}} className="team-edit-form">
      <div className="team-editor-title"><h4>{saved?t('แก้ไขทีม','Edit team'):t('ทีมใหม่','New team')}</h4><span>{report.success?t('รายชื่อพร้อมใช้','Roster ready'):`${filled}/8 · ${t('บันทึกเป็นร่างได้','Can save as draft')}`}{saved&&dirty?` · ${t('ยังไม่บันทึก','Unsaved')}`:''}</span></div>
      <div className="team-basics"><label><span>{t('ชื่อทีม','Team name')} <i className="required-label">*</i></span><input ref={nameInput} maxLength={80} autoComplete="off" value={value.name} placeholder={t('เช่น Zodiac','e.g. Zodiac')} aria-invalid={!!error&&!value.name.trim()} onChange={e=>setValue(v=>({...v,name:e.target.value}))}/></label><details className="team-logo-editor"><summary>{t('โลโก้ทีม (เพิ่มภายหลังได้)','Team logo (optional)')}</summary><label>{t('ลิงก์โลโก้','Logo URL')}<input data-team-logo maxLength={500} value={value.roster.logoPath} placeholder="https://… / /images/…" onChange={e=>setValue(v=>({...v,roster:{...v.roster,logoPath:e.target.value}}))}/></label></details></div>
      <TeamRosterFields key={value.id} roster={value.roster} locale={locale} onChange={roster=>setValue(v=>({...v,roster}))}/>
      {missing.length>0 && <p className="roster-hint">{t('ยังขาด','Missing')}: {missing.map(m=>memberLabel(m.slot,locale)).join(' · ')} — {t('บันทึกเป็นร่างได้','You can save a draft')}</p>}
      {duplicate && <p className="validation warning">{t('มีชื่อสมาชิกซ้ำ แก้ชื่อให้ไม่ซ้ำก่อนนำทีมไปแข่ง · บันทึกร่างได้','Some member names repeat. Fix them before using the team; draft saving is available.')}</p>}
      {error && <p className="validation error" role="alert">{error}</p>}
      <div className="team-save-bar"><div role="status" aria-live="polite">{note || t('เก็บในเบราว์เซอร์นี้ · ส่งออก JSON เพื่อสำรอง','Saved in this browser · export JSON for backup')}</div><div className="team-save-actions"><button className="secondary-btn" type="button" disabled={library.blocked} onClick={()=>save(true)}>{t('บันทึกแล้วเพิ่มทีมถัดไป','Save & add next team')}</button><button className="primary-btn" type="submit" disabled={library.blocked}>{report.success?t('บันทึกทีม','Save team'):t('บันทึกทีมเป็นร่าง','Save team draft')}</button></div></div>
    </form>
    {saved && <div className="team-delete"><button type="button" className="small-btn danger" onClick={()=>setRemove(value.id)}>{t('ลบทีมนี้','Delete this team')}</button></div>}
    {remove && <div className="action-review" role="dialog" aria-label={t('ลบทีม','Delete team')}><span>{t('ลบทีมนี้จากคลัง? ห้องที่สร้างไว้ยังใช้ข้อมูลเดิม','Delete this saved team? Existing rooms keep their roster.')}</span><button className="secondary-btn" onClick={()=>setRemove('')}>{t('ยกเลิก','Cancel')}</button><button className="secondary-btn danger" onClick={()=>{try{setLibrary({teams:deleteTeam(localStorage,remove),blocked:false});drafts.current.delete(remove);setRemove('');setValue(emptyTeam());setNote(t('ลบทีมแล้ว','Team deleted'));}catch{setError(t('ลบทีมไม่ได้ ข้อมูลเดิมยังอยู่','Could not delete; existing data remains'));}}}>{t('ยืนยันลบทีม','Delete team')}</button></div>}
  </div>;
}
