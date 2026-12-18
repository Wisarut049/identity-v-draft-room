"use client";
import { useState } from 'react';
import type { AccessRole, CommandPayload, Game, Locale, PublicMatch, TeamId } from '../domain/types';
import { portraitPath } from './media';
import { eligibleMembers } from '../domain/roster';
import { memberLabel } from './TeamRosterFields';
import { playerNameFor } from '../domain/players';

type Props = { match: PublicMatch; game: Game; role: AccessRole | null; locale: Locale; busy: boolean; command: (p: CommandPayload) => Promise<boolean> };
function TeamAssignment({ match, game, team, locale, busy, command }: Props & {team:TeamId}) {
  const t = (th:string,en:string) => locale === 'th' ? th : en;
  const picks = game.records.filter(r => r.team === team && r.action === 'pick' && r.characterId);
  const [names,setNames] = useState<Record<string,string>>(() => Object.fromEntries(picks.map(r => [r.characterId!,game.players?.names[r.characterId!] ?? ''])));
  const roster = game.broadcast?.teams[team] ?? match.config.teams[team].roster;
  const options = eligibleMembers(roster, game.sides.hunter === team ? 'hunter' : 'survivor');
  const normalized = picks.map(r => (names[r.characterId!] ?? '').trim().normalize('NFKC').toLowerCase());
  const duplicate = new Set(normalized.filter(Boolean)).size !== normalized.filter(Boolean).length;
  const valid = normalized.every(Boolean) && !duplicate && (!roster?.members || picks.every(r=>options.some(m=>m.name === names[r.characterId!])));
  const confirm = () => command({type:'ASSIGN_PLAYERS',gameNumber:game.number,teamId:team,names:Object.fromEntries(picks.map(r=>[r.characterId!,names[r.characterId!]!.trim()]))});
  return <form onSubmit={e => { e.preventDefault(); if(valid && !busy) void confirm(); }}>
    <datalist id={`players-${game.number}-${team}`}>{options.map(name => <option key={name.slot} value={name.name}/>)}</datalist>
    {picks.map(r => {const c=match.catalog.find(c=>c.id===r.characterId)!;return <label className="player-assignment-row" key={c.id}><img src={portraitPath(c)} alt=""/><span><small>{c.name[locale]}</small>{roster?.members ? <select required aria-label={`${t('ผู้เล่น','Player')} · ${c.name[locale]}`} value={names[c.id] ?? ''} disabled={busy} onChange={e=>setNames(v=>({...v,[c.id]:e.target.value}))}><option value="">{t('เลือกผู้เล่น','Choose player')}</option>{options.map(m=><option key={m.slot} value={m.name} disabled={picks.some(other=>other.characterId!==c.id && names[other.characterId!]===m.name)}>{m.name} · {memberLabel(m.slot,locale)}</option>)}</select> : <input list={`players-${game.number}-${team}`} maxLength={50} required aria-label={`${t('ผู้เล่น','Player')} · ${c.name[locale]}`} value={names[c.id] ?? ''} placeholder={t('เลือกหรือพิมพ์ชื่อผู้เล่น','Choose or type a player name')} disabled={busy} onChange={e=>setNames(v=>({...v,[c.id]:e.target.value}))}/>}</span></label>})}
    {!picks.length && <p className="muted">{t('ไม่มีตัวละครที่ล็อกไว้ในฝั่งนี้','No locked characters on this side')}</p>}
    {duplicate && <p className="invalid-text" role="alert">{t('ผู้เล่นหนึ่งคนเลือกได้หนึ่งตัวละคร ชื่อในทีมต้องไม่ซ้ำกัน','Each player can control one character. Use distinct names.')}</p>}
    <button className="primary-btn" type="submit" disabled={busy || !valid}>{busy?t('กำลังบันทึก…','Saving…'):t('ยืนยันผู้เล่นของทีม','Confirm team players')}</button>

  </form>;
}
export default function PlayerAssignmentPanel(props:Props) {
  const {match,game,role,locale,busy,command}=props;
  const t=(th:string,en:string)=>locale==='th'?th:en;
  const own=role==='teamA'?'A':role==='teamB'?'B':null;
  const admin=role==='admin';
  const [reopen,setReopen]=useState(false);
  return <div className="player-assignment-panel"><div className="section-heading"><h3>{t('จับคู่ผู้เล่นกับตัวละคร','Assign players to characters')}</h3><span className="muted">{game.players?.phase==='locked'?'2 / 2':`${game.players?.lockedTeams.length ?? 0} / 2`}</span></div><p className="muted">{t('ดราฟต์เสร็จแล้ว เลือกว่าใครเล่นตัวไหน ยืนยันทั้งสองทีมก่อนเลือกจุดเกิด','Draft complete. Choose who plays each character, then both teams confirm before selecting spawn zones.')}</p>
    <div className="player-assignment-teams">{([game.sides.survivor,game.sides.hunter] as TeamId[]).map(team=>{
      const locked=game.players?.lockedTeams.includes(team);
      return <section className={`assignment-team ${team===game.sides.hunter?'hunter':'survivor'}`} key={team}><h4>{match.config.teams[team].name}<small>{team===game.sides.hunter?'HUNTER':'SURVIVORS'} · {locked?'✓':t('รอยืนยัน','PENDING')}</small></h4>{!locked && !game.score && (admin || own===team) ? <TeamAssignment {...props} team={team}/> : game.records.filter(r=>r.team===team&&r.action==='pick'&&r.characterId).map(r=>{const c=match.catalog.find(c=>c.id===r.characterId)!;return <div className="confirmed-player" key={c.id}><img src={portraitPath(c)} alt=""/><span><strong>{playerNameFor(game,c.id)||t('รอทีมเลือกผู้เล่น','Awaiting team assignment')}</strong><small>{c.name[locale]}</small></span></div>})}</section>;
    })}</div>
    {admin && !game.score && (!game.players || !!game.players.lockedTeams.length) && <button className="small-btn" disabled={busy} onClick={()=>{setReopen(true);}}>{t('เปิดแก้ผู้เล่นใหม่ / ล้างจุดเกิด','Reopen assignments / clear spawns')}</button>}
    {reopen && <div className="action-review" role="dialog" aria-label={t('เปิดแก้ผู้เล่น','Reopen players')}><strong>{t('ทั้งสองทีมต้องยืนยันใหม่ และจุดเกิดทั้งหมดจะถูกล้าง','Both teams must confirm again. All spawn positions will be cleared.')}</strong><div className="button-row"><button className="secondary-btn" onClick={()=>setReopen(false)}>{t('ยกเลิก','Cancel')}</button><button className="primary-btn" disabled={busy} onClick={async()=>{if(await command({type:'REOPEN_PLAYERS',gameNumber:game.number,reason:'Referee reopened player assignments and cleared spawns'}))setReopen(false);}}>{t('เปิดแก้และล้างจุดเกิด','Reopen and clear spawns')}</button></div></div>}
  </div>;
}
