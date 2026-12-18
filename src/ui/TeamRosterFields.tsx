"use client";
import { useRef, useState } from 'react';
import type { BroadcastTeam, Locale, MemberSlot, TeamMember } from '../domain/types';
import { applyRosterNames, editorMembers, starterSlot, withMembers } from '../domain/roster';
import { BroadcastImage } from './BroadcastBoard';

export function memberLabel(slot: MemberSlot, locale: Locale): string {
  const th = locale === 'th';
  if (slot === 'coach') return th ? 'โค้ช' : 'Coach';
  if (slot === 'hunter-main') return th ? 'ฮันเตอร์หลัก' : 'Hunter starter';
  if (slot === 'hunter-reserve') return th ? 'ฮันเตอร์สำรอง' : 'Hunter reserve';
  if (slot === 'survivor-reserve') return th ? 'เซอร์ไวเวอร์สำรอง' : 'Survivor reserve';
  return `${th ? 'เซอร์ไวเวอร์หลัก' : 'Survivor starter'} ${slot.slice(-1)}`;
}
export default function TeamRosterFields({ roster, locale, onChange }: { roster: BroadcastTeam; locale: Locale; onChange: (roster: BroadcastTeam) => void }) {
  const members = editorMembers(roster);
  const t = (th: string, en: string) => locale === 'th' ? th : en;
  const [bulk, setBulk] = useState(''), [pasteOpen, setPasteOpen] = useState(false), [error, setError] = useState('');
  const [optionalOpen, setOptionalOpen] = useState(()=>members.some(m=>!starterSlot(m.slot)&&(m.name||m.photoPath)));
  const root = useRef<HTMLDivElement>(null);
  const change = (slot: MemberSlot, field: keyof TeamMember, value: string) => onChange(withMembers(roster, members.map(m => m.slot === slot ? { ...m, [field]: value } : m)));
  const pasteNames = (text: string) => {
    try { const next=applyRosterNames(roster,text);onChange(next);setError('');setPasteOpen(false);if(next.members?.some(m=>!starterSlot(m.slot)&&m.name))setOptionalOpen(true); }
    catch { setError(t('วางได้ไม่เกิน 8 บรรทัด ชื่อละไม่เกิน 50 ตัวอักษร','Use up to 8 lines, with at most 50 characters per name')); }
  };
  const row = (m: TeamMember) => <section className={`roster-member ${m.slot.startsWith('hunter')?'hunter':m.slot==='coach'?'coach':'survivor'}`} key={m.slot}>
    <span className="member-photo"><BroadcastImage src={m.photoPath} fallback={<span>{m.slot==='coach'?'C':m.slot.startsWith('hunter')?'H':m.slot==='survivor-reserve'?'S':m.slot.slice(-1)}</span>}/></span>
    <div className="member-fields"><label>{memberLabel(m.slot,locale)}<input data-roster-name={m.slot} aria-label={memberLabel(m.slot,locale)} autoComplete="off" maxLength={50} value={m.name} placeholder={t('ชื่อในเกม','In-game name')} enterKeyHint="next" onChange={e=>change(m.slot,'name',e.target.value)} onPaste={e=>{if(m.slot==='survivor-1'){const text=e.clipboardData.getData('text');if(text.includes('\n')){e.preventDefault();pasteNames(text);}}}} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();const inputs=Array.from(root.current!.querySelectorAll<HTMLInputElement>('input[data-roster-name]')).filter(input=>input.offsetParent!==null);inputs[inputs.indexOf(e.currentTarget)+1]?.focus();}}}/></label><details className="member-photo-editor"><summary>{t('รูปผู้เล่น','Player photo')}</summary><label>{t('ลิงก์รูป HTTPS หรือ /images/','Photo URL: HTTPS or /images/')}<input data-photo-slot={m.slot} maxLength={500} value={m.photoPath} placeholder="https://… / /images/…" onChange={e=>change(m.slot,'photoPath',e.target.value)}/></label></details></div>
  </section>;
  return <div ref={root} className="roster-editor"><div className="roster-summary"><div><strong>{t('ผู้เล่นตัวหลัก','Starting players')}</strong><span>{members.filter(m=>starterSlot(m.slot)&&m.name.trim()).length}/5 {t('คน','players')}</span></div><button type="button" className="small-btn" aria-expanded={pasteOpen} onClick={()=>setPasteOpen(v=>!v)}>{t('วางรายชื่อหลายคน','Paste player list')}</button></div>
    {pasteOpen && <div className="roster-paste"><label>{t('คนละบรรทัด: เซอร์ 4 คน → ฮัน → สำรองเซอร์ → สำรองฮัน → โค้ช','One per line: 4 survivors, hunter, survivor reserve, hunter reserve, coach')}<textarea rows={5} maxLength={408} value={bulk} placeholder={'Survivor 1\nSurvivor 2\nSurvivor 3\nSurvivor 4\nHunter'} onChange={e=>setBulk(e.target.value)}/></label><button type="button" className="secondary-btn" disabled={!bulk.trim()} onClick={()=>pasteNames(bulk)}>{t('ใส่รายชื่อลงช่อง','Fill roster')}</button></div>}
    {error&&<p className="validation error" role="alert">{error}</p>}
    <div className="roster-members">{members.filter(m=>starterSlot(m.slot)).map(row)}</div>
    <button className="roster-optional-toggle secondary-btn" type="button" aria-expanded={optionalOpen} onClick={()=>setOptionalOpen(v=>!v)}>{optionalOpen?'−':'＋'} {t('ตัวสำรองและโค้ช','Reserves & coach')}<span>{members.filter(m=>!starterSlot(m.slot)&&m.name.trim()).length}/3 · {t('ไม่บังคับ','optional')}</span></button>
    <div className="roster-members roster-optional" hidden={!optionalOpen}>{members.filter(m=>!starterSlot(m.slot)).map(row)}</div>
    <p className="roster-hint">{t('กด Enter เพื่อไปคนถัดไป หรือวางหลายบรรทัดในช่องเซอร์คนแรก','Press Enter for the next player, or paste multiple lines into the first survivor field')}</p>
  </div>;
}
