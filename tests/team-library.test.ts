import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { saveTeam, loadTeams, deleteTeam, importTeams, TEAM_LIBRARY_KEY, type TeamStorage, type SavedTeam } from '../src/client/team-library.ts';
import { defaultBroadcast } from '../src/domain/broadcast.ts';
import { applyRosterNames, editorMembers, withMembers } from '../src/domain/roster.ts';
import { configSchema, rosterLibrarySchema } from '../src/domain/schema.ts';
import { loadPreset } from '../src/domain/presets.ts';
class MemoryStorage implements TeamStorage { value: string | null = null; getItem(key:string){assert.equal(key,TEAM_LIBRARY_KEY);return this.value;} setItem(key:string,value:string){assert.equal(key,TEAM_LIBRARY_KEY);this.value=value;} }
const fresh=(id:string):SavedTeam=>({id,name:`Team ${id}`,roster:defaultBroadcast().teams.A});
const ready=(id:string):SavedTeam=>({...fresh(id),roster:applyRosterNames(defaultBroadcast().teams.A,'One Player\nTwo Player\nThree Player\nFour Player\nHunter Player')});
describe('Multiple-team library persistence and quick entry',()=>{
 it('saves teams 1, 2, 3 and later teams, edits team 2 in place and preserves all other teams after reload',()=>{
  const store=new MemoryStorage();for(let i=1;i<=25;i++)saveTeam(store,ready(String(i)));
  const before=loadTeams(store);saveTeam(store,{...before[1]!,name:'Updated second team'});
  const reloaded=loadTeams(store);assert.equal(reloaded.length,25);assert.equal(reloaded[1]!.name,'Updated second team');
  assert.deepEqual(reloaded.filter(t=>t.id!=='2'),before.filter(t=>t.id!=='2'));
 });
 it('saves a name-only draft and promotes it after five starters are filled; drafts are invalid match rosters',()=>{
  const store=new MemoryStorage();const saved=saveTeam(store,fresh('draft'));assert.equal(saved.team.draft,true);
  const config=loadPreset('bo1').config;config.teams.A={name:saved.team.name,roster:saved.team.roster};assert.equal(configSchema.safeParse(config).success,false);
  const next=saveTeam(store,{...saved.team,roster:applyRosterNames(saved.team.roster,'S1\nS2\nS3\nS4\nH1')});
  assert.equal(next.team.draft,undefined);assert.equal(next.teams.length,1);config.teams.A.roster=next.team.roster;assert.equal(configSchema.safeParse(config).success,true);
 });
 it('does not trim spaces while typing and normalises only at save',()=>{
  const members=editorMembers(defaultBroadcast().teams.A);members[0]!.name='First ';
  const edited=withMembers(defaultBroadcast().teams.A,members);assert.equal(edited.members![0]!.name,'First ');
  const saved=saveTeam(new MemoryStorage(),{...fresh('spaces'),roster:edited});assert.equal(saved.team.roster.members![0]!.name,'First');
 });
 it('fills multiline names in documented role order, preserves photos and rejects excess input without partial writes',()=>{
  const roster=defaultBroadcast().teams.A;roster.hunterPhoto='/images/hunter.png';const full=applyRosterNames(roster,'S1\r\nS2\r\nS3\r\nS4\r\nH1\r\nSR\r\nHR\r\nCoach');
  assert.equal(full.hunterName,'H1');assert.equal(full.members!.find(m=>m.slot==='hunter-reserve')!.name,'HR');assert.equal(full.hunterPhoto,'/images/hunter.png');assert.equal(full.members!.at(-1)!.name,'Coach');
  assert.throws(()=>applyRosterNames(roster,Array(9).fill('Name').join('\n')));assert.throws(()=>applyRosterNames(roster,'X'.repeat(51)));assert.equal(roster.hunterName,'');
 });
 it('merges a new team into the latest stored collection and imports drafts without losing ready or legacy teams',()=>{
  const store=new MemoryStorage();saveTeam(store,ready('1'));const oldTab=loadTeams(store);saveTeam(store,ready('2'));saveTeam(store,{...oldTab[0]!,name:'Edited from older tab'});assert.equal(loadTeams(store).length,2);
  const old={schemaVersion:1,teams:[fresh('legacy')]};importTeams(store,old);saveTeam(store,fresh('draft'));const exported=JSON.parse(store.value!);const other=new MemoryStorage();assert.equal(importTeams(other,exported).length,4);assert.equal(loadTeams(other).find(t=>t.id==='draft')!.draft,true);
 });
 it('never replaces corrupt or duplicate-ID stored data with an empty collection, and preserves data on storage failure',()=>{
  const store=new MemoryStorage();store.value='{invalid';assert.throws(()=>saveTeam(store,ready('1')));assert.equal(store.value,'{invalid');
  assert.equal(rosterLibrarySchema.safeParse({schemaVersion:1,teams:[ready('same'),ready('same')]}).success,false);
  store.value=null;saveTeam(store,ready('1'));const before=store.value;store.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};assert.throws(()=>saveTeam(store,ready('2')));assert.equal(store.value,before);
 });
 it('removes only the selected team and permits incomplete/duplicate-name drafts without admitting them to match config',()=>{
  const store=new MemoryStorage();saveTeam(store,ready('1'));saveTeam(store,ready('2'));saveTeam(store,ready('3'));deleteTeam(store,'2');assert.deepEqual(loadTeams(store).map(t=>t.id),['1','3']);
  const draft=saveTeam(store,{...fresh('dup'),roster:applyRosterNames(defaultBroadcast().teams.A,'Name\nname')}).team;assert.equal(draft.draft,true);
  const config=loadPreset('bo1').config;config.teams.A.roster=draft.roster;assert.equal(configSchema.safeParse(config).success,false);
 });
});
