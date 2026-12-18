import assert from 'node:assert/strict';
import { describe,it } from 'node:test';
import { membersSchema,rosterLibrarySchema } from '../src/domain/schema.ts';
import { defaultBroadcast } from '../src/domain/broadcast.ts';
import { editorMembers,eligibleMembers,withMembers } from '../src/domain/roster.ts';
import { currentGame,publicMatch } from '../src/domain/index.ts';
import { fixture,start,finishGame,send,expectCode,teamA,teamB,spectator } from './helpers.ts';
const team=(prefix='P')=>withMembers(defaultBroadcast().teams.A,editorMembers(defaultBroadcast().teams.A).map((m,i)=>({...m,name:`${prefix}${i+1}`,photoPath:`/images/${prefix}${i+1}.png`})));
const drafted=()=>finishGame(start(fixture('bo3',p=>{p.config.teams.A.roster=team('A');p.config.teams.B.roster=team('B');})));
const assignments=(m:ReturnType<typeof drafted>,id:'A'|'B',names:string[])=>({type:'ASSIGN_PLAYERS' as const,gameNumber:currentGame(m).number,teamId:id,names:Object.fromEntries(currentGame(m).records.filter(r=>r.action==='pick'&&r.team===id&&r.characterId).map((r,i)=>[r.characterId!,names[i]!]))});
describe('Team members, starters, reserves and coach',()=>{
 it('accepts five starters through eight members and preserves photos through JSON export/import',()=>{
  const roster=team();assert.equal(roster.members!.length,8);
  assert.equal(membersSchema.parse(roster.members!.filter(m=>!m.slot.endsWith('reserve')&&m.slot!=='coach')).length,5);
  const data={schemaVersion:1,teams:[{id:'team-1',name:'Zodiac',roster}]};
  assert.deepEqual(rosterLibrarySchema.parse(JSON.parse(JSON.stringify(data))),data);
 });
 it('rejects missing starters, duplicate slots, duplicate normalized names and unsafe photo URLs',()=>{
  const members=team().members!;
  for(const bad of [members.filter(m=>m.slot!=='survivor-1'),[...members,members[0]],members.map((m,i)=>i===1?{...m,name:' p1 '}:m),members.map((m,i)=>i===1?{...m,photoPath:'javascript:alert(1)'}:m)])assert.equal(membersSchema.safeParse(bad).success,false);
 });
 it('opens old five-player libraries without losing names or photos and upgrades only on save',()=>{
  const roster=defaultBroadcast().teams.A;roster.survivorNames=['One','Two','Three','Four'];roster.hunterName='Hunter';roster.hunterPhoto='/images/h.png';
  const old={schemaVersion:1,teams:[{id:'old',name:'Old team',roster}]};assert.deepEqual(rosterLibrarySchema.parse(old),old);
  const upgraded=withMembers(roster,editorMembers(roster));assert.equal(upgraded.members!.length,5);assert.equal(upgraded.members!.find(m=>m.slot==='hunter-main')!.photoPath,'/images/h.png');assert.equal(roster.members,undefined);
 });
 it('offers five survivor choices, two hunter choices, never coach or the other side',()=>{
  assert.deepEqual(eligibleMembers(team(),'survivor').map(m=>m.name),['P1','P2','P3','P4','P6']);
  assert.deepEqual(eligibleMembers(team(),'hunter').map(m=>m.name),['P5','P7']);
 });
 it('server accepts substitutes, canonicalises names and snapshots their photos for viewers',()=>{
  let m=drafted();m=send(m,assignments(m,'A',['a6','A2','A3','A4']),teamA);m=send(m,assignments(m,'B',['B7']),teamB);
  const g=publicMatch(m,spectator).games[0]!;assert.equal(g.players!.phase,'locked');
  const first=g.records.find(r=>r.action==='pick'&&r.team==='A')!.characterId!;assert.equal(g.players!.names[first],'A6');assert.equal(g.players!.photos![first],'/images/A6.png');
 });
 it('server rejects coaches, wrong sides, unregistered players and repeated substitutes atomically',()=>{
  const m=drafted();for(const name of ['A8','A5','Someone'])expectCode('PLAYER_NOT_ELIGIBLE',()=>send(m,assignments(m,'A',[name,'A2','A3','A4']),teamA));
  expectCode('PLAYER_NOT_ELIGIBLE',()=>send(m,assignments(m,'B',['B1']),teamB));
  expectCode('DUPLICATE_PLAYER',()=>send(m,assignments(m,'A',['A6','a6','A3','A4']),teamA));assert.deepEqual(currentGame(m).players!.names,{});
 });
 it('keeps the saved roster after side swap and excludes previous survivor players from hunter selection',()=>{
  let m=drafted();m=send(m,assignments(m,'A',['A1','A2','A3','A4']),teamA);m=send(m,assignments(m,'B',['B5']),teamB);
  m=send(m,{type:'RECORD_SCORE',gameNumber:1,scores:{A:3,B:1},reason:'Referee recorded game score'});m=send(m,{type:'NEXT_GAME'});assert.equal(currentGame(m).phase,'waiting');m=finishGame(send(m,{type:'START_GAME'}));
  assert.equal(currentGame(m).sides.hunter,'A');expectCode('PLAYER_NOT_ELIGIBLE',()=>send(m,assignments(m,'A',['A1']),teamA));m=send(m,assignments(m,'A',['A7']),teamA);assert.equal(Object.values(currentGame(m).players!.names)[0],'A7');
 });
});
