import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { currentGame, currentStep, publicMatch, validateDefinition, batchSteps, sampleCatalog, dispatch, loadPreset, importPreset, exportPreset } from '../src/domain/index.ts';
import { defaultBroadcast } from '../src/domain/broadcast.ts';
import { fixture, send, start, finishGame, expectCode, teamA, teamB, spectator, admin, withScore, withPlayers } from './helpers.ts';
import type { Match } from '../src/domain/types.ts';
const noBans = () => fixture('bo3', p => { p.rules.steps = p.rules.steps.filter(s => s.action === 'pick'); p.rules.banCounts = { survivor: 0, hunter: 0 }; });
const spawns = () => send(withPlayers(finishGame(start(fixture('bo1', p => { p.config.spawnSelection = true; })))), { type: 'SET_SPAWN_MAP', gameNumber: 1, mapId: 'sacred-heart-hospital', reason: 'Map choice' });
function placeAll(m: Match): Match { let next=m; const game=currentGame(m); for(const [i,r] of game.records.filter(r=>r.action==='pick').entries()) next=send(next,{type:'PLACE_SPAWN',gameNumber:game.number,characterId:r.characterId!,position:{x:(i%3+.5)/3,y:(Math.floor(i/3)+.5)/3,floor:0}},r.team==='A'?teamA:teamB); return next; }
describe('Tournament workflow: prepare, start, score, spawn and grouped actions', () => {
  it('requires an explicit score, prepares without a timer, and starts only on Admin command', () => {
    const done=finishGame(start(fixture('bo3')));
    expectCode('SCORE_REQUIRED',()=>send(done,{type:'NEXT_GAME'}));
    const ready=send(withScore(done),{type:'NEXT_GAME'});
    assert.equal(currentGame(ready).phase,'waiting'); assert.equal(currentGame(ready).turn,null); assert.equal(currentGame(ready).startedAt,null);
    expectCode('NO_ACTIVE_TURN',()=>send(ready,{type:'SELECT_CHARACTER',characterId:'survivor-01'},teamA));
    expectCode('FORBIDDEN',()=>send(ready,{type:'START_GAME'},teamB));
    const started=send(ready,{type:'START_GAME'}); assert.equal(currentGame(started).turn!.deadlineAt,started.updatedAt+45000);
    const undone=send(started,{type:'UNDO',reason:'Not ready'}); assert.equal(currentGame(undone).phase,'waiting'); assert.equal(currentGame(undone).turn,null);
  });
  it('accepts zero-zero as an intentional score and denies spectator score writes and stale game forms', () => {
    const done=withPlayers(finishGame(start()));
    const payload={type:'RECORD_SCORE' as const,gameNumber:1,scores:{A:0,B:0},reason:'Draw'};
    expectCode('FORBIDDEN',()=>send(done,payload,spectator)); expectCode('GAME_CHANGED',()=>send(done,{...payload,gameNumber:2}));
    const scored=send(done,payload); assert.equal(scored.status,'finished'); assert.equal(currentGame(scored).score!.A,0);
    expectCode('INVALID_INPUT',()=>send(done,{...payload,scores:{A:-1,B:4}}));
    assert.equal(currentGame(send(scored,{type:'UNDO',reason:'Correction'})).score,undefined);
  });
  it('groups contiguous matching turns, keeps provisional choices private, and commits once', () => {
    let m=start(noBans()); const group=batchSteps(currentGame(m)); assert.equal(group.length,4);
    const ids=m.catalog.filter(c=>c.side==='survivor').slice(0,4).map(c=>c.id);
    m=send(m,{type:'SELECT_CHARACTERS',characterIds:ids},teamA);
    assert.equal(currentGame(m).records.length,0); assert.equal(publicMatch(m,spectator).games[0]!.turn!.selection,null); assert.equal(publicMatch(m,teamB).games[0]!.turn!.selection,null);
    const locked=send(m,{type:'CONFIRM_SELECTION'},teamA); assert.equal(currentGame(locked).records.length,4); assert.equal(locked.revision,m.revision+1); assert.equal(currentStep(locked)!.characterSide,'hunter');
    const undone=send(locked,{type:'UNDO',reason:'Wrong lineup'}); assert.equal(currentGame(undone).records.length,0); assert.equal(currentGame(undone).turn!.selection,null);
  });
  it('rejects duplicate, wrong-side, boundary-crossing and stale batch commits without partial writes', () => {
    const m=start(noBans()); const ids=m.catalog.filter(c=>c.side==='survivor').slice(0,5).map(c=>c.id);
    expectCode('INVALID_BATCH',()=>send(m,{type:'SELECT_CHARACTERS',characterIds:[ids[0]!,ids[0]!]},teamA));
    expectCode('INVALID_BATCH',()=>send(m,{type:'ADMIN_LOCK_BATCH',characterIds:ids,reason:'Invalid'}));
    expectCode('WRONG_CHARACTER_SIDE',()=>send(m,{type:'ADMIN_LOCK_BATCH',characterIds:[ids[0]!,'hunter-01'],reason:'Invalid'}));
    assert.equal(currentGame(m).records.length,0);
    const next=send(m,{type:'ADMIN_LOCK_BATCH',characterIds:ids.slice(0,4),reason:'Lock all'});
    expectCode('STALE_REVISION',()=>dispatch(next,{type:'ADMIN_LOCK_BATCH',characterIds:ids.slice(0,4),reason:'Retry',expectedRevision:m.revision},admin,{now:next.updatedAt+1}));
  });
  it('allows deselection without creating public history',()=>{ const m=send(start(noBans()),{type:'SELECT_CHARACTERS',characterIds:[]},teamA); assert.equal(currentGame(m).turn!.selection,null); assert.equal(m.audit.length,1); });
  it('creates the post-draft spawn stage without reopening a finished Bo1',()=>{ const m=spawns(); assert.equal(m.status,'finished'); assert.equal(currentGame(m).spawn!.phase,'selecting'); assert.equal(currentGame(m).turn,null); });
  it('checks spawn ownership, coordinates, floors, picked characters and overlap on the server',()=>{
    let m=spawns();const id=currentGame(m).records.find(r=>r.action==='pick'&&r.team==='A')!.characterId!;
    const payload={type:'PLACE_SPAWN' as const,gameNumber:1,characterId:id,position:{x:.2,y:.4,floor:0}};
    expectCode('FORBIDDEN',()=>send(m,payload,teamB)); expectCode('FORBIDDEN',()=>send(m,payload,spectator));
    expectCode('INVALID_INPUT',()=>send(m,{...payload,position:{x:1.01,y:.4,floor:0}},teamA));
    expectCode('INVALID_FLOOR',()=>send(m,{...payload,position:{x:.2,y:.4,floor:20}},teamA));
    expectCode('NOT_PICKED',()=>send(m,{...payload,characterId:'survivor-01'},teamA));
    m=send(m,payload,teamA); const other=currentGame(m).records.find(r=>r.action==='pick'&&r.team==='A'&&r.characterId!==id)!.characterId!;
    expectCode('SPAWN_OCCUPIED',()=>send(m,{...payload,characterId:other},teamA));
  });
  it('requires complete positions, locks teams independently and then permits scoring',()=>{
    let m=spawns(); expectCode('SPAWN_INCOMPLETE',()=>withScore(m)); expectCode('SPAWN_INCOMPLETE',()=>send(m,{type:'LOCK_SPAWNS',gameNumber:1,teamId:'A'},teamA));
    m=placeAll(m); expectCode('FORBIDDEN',()=>send(m,{type:'LOCK_SPAWNS',gameNumber:1,teamId:'B'},teamA));
    m=send(m,{type:'LOCK_SPAWNS',gameNumber:1,teamId:'A'},teamA); const id=currentGame(m).records.find(r=>r.action==='pick'&&r.team==='A')!.characterId!;
    expectCode('SPAWNS_LOCKED',()=>send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.2,y:.2,floor:0}},teamA));
    m=send(m,{type:'LOCK_SPAWNS',gameNumber:1,teamId:'B'},teamB); assert.equal(currentGame(m).spawn!.phase,'locked');
    m=withScore(m); expectCode('SCORE_LOCKED',()=>send(m,{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'sacred-heart-hospital',reason:'Change'}));
  });
  it('map changes reset all placements and Undo restores them; game reset clears spawns and score',()=>{
    let m=placeAll(spawns());const prior=structuredClone(currentGame(m).spawn);
    m=send(m,{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'sacred-heart-hospital',reason:'Reposition'});assert.deepEqual(currentGame(m).spawn!.positions,{});
    m=send(m,{type:'UNDO',reason:'Restore'});assert.deepEqual(currentGame(m).spawn,prior);
    m=send(m,{type:'SKIP_SPAWN',gameNumber:1,reason:'Referee agreed in game'});m=withScore(m);m=send(m,{type:'RESET_GAME',reason:'Redraft'});
    assert.equal(currentGame(m).spawn,undefined);assert.equal(currentGame(m).score,undefined);
  });
  it('denies teams changing scene/map or skipping spawns and logs Admin scene changes',()=>{
    const m=spawns();expectCode('FORBIDDEN',()=>send(m,{type:'SET_SCENE',scene:'lineup'},teamA));expectCode('FORBIDDEN',()=>send(m,{type:'SKIP_SPAWN',gameNumber:1,reason:'Skip'},teamB));
    const next=send(m,{type:'SET_SCENE',scene:'lineup'});assert.equal(currentGame(next).broadcast!.scene,'lineup');assert.equal(next.audit.at(-1)!.kind,'SET_SCENE');
  });
  it('resolves per-game ban counts and validates the complete global pool',()=>{
    const m=fixture('bo3',p=>{const steps=structuredClone(p.rules.steps);steps.unshift({id:'extra-ban',team:'hunter',action:'ban',characterSide:'survivor'});p.rules.gameProfiles={'2':{steps,banCounts:{survivor:2,hunter:1}}};});
    let next=send(withScore(finishGame(start(m))),{type:'NEXT_GAME'});assert.equal(currentGame(next).plan.length,currentGame(m).plan.length+1);assert.equal(currentGame(next).rulesSnapshot.banCounts.survivor,2);
    next=send(next,{type:'START_GAME'});assert.equal(currentStep(next)!.id,'extra-ban');assert.equal(currentStep(next)!.team,'A');
    const bad=structuredClone(m.rules);bad.gameProfiles!['2']!.steps[0]!.action='pick';assert.equal(validateDefinition(m.config,bad,sampleCatalog).valid,false);
    const tiny=sampleCatalog.filter(c=>c.side==='hunter'||Number(c.id.split('-')[1])<=13);const heavy=structuredClone(m.rules);heavy.gameProfiles!["3"]=structuredClone(heavy.gameProfiles!["2"]!);assert.equal(validateDefinition(m.config,heavy,tiny).valid,false);
  });
  it('cannot rewrite an executed per-game step and preserves current snapshot on future edits',()=>{
    let m=start(noBans()); m=send(m,{type:'ADMIN_LOCK',characterId:'survivor-01',reason:'First'});
    const rules=structuredClone(m.rules);rules.gameProfiles={'1':{steps:[...rules.steps].reverse(),banCounts:rules.banCounts}};
    expectCode('INVALID_RULES',()=>send(m,{type:'EDIT_RULES',rules,reason:'Invalid rewrite'}));
  });
  it('loads team names, player roster and logos as an independent room snapshot and round-trips profiles',()=>{
    const roster=defaultBroadcast().teams.A;roster.logoPath='/images/characters/survivor-placeholder.svg';roster.survivorNames=['One','Two','Three','Four'];
    const m=fixture('bo3',p=>{p.config.teams.A={name:'Saved team',roster};p.rules.gameProfiles={'2':{steps:p.rules.steps,banCounts:p.rules.banCounts}};});
    roster.survivorNames[0]='changed';assert.equal(currentGame(m).broadcast!.teams.A.survivorNames[0],'One');
    const preset={schemaVersion:1 as const,config:m.config,rules:m.rules};assert.deepEqual(importPreset(exportPreset(preset,sampleCatalog),sampleCatalog),preset);
    assert.equal(loadPreset('bo1').config.spawnSelection,true);
  });
});

it('synchronizes the displayed spawn floor only when it exists and only for Admin',()=>{
  const m=spawns(); const updated=send(m,{type:'SET_SCENE',scene:'spawn',floor:0});assert.equal(currentGame(updated).broadcast!.spawnFloor,0);
  expectCode('INVALID_FLOOR',()=>send(m,{type:'SET_SCENE',scene:'spawn',floor:1}));
  expectCode('INVALID_FLOOR',()=>send(m,{type:'SET_SCENE',scene:'spawn',floor:20}));
  expectCode('FORBIDDEN',()=>send(m,{type:'SET_SCENE',scene:'spawn',floor:0},teamA));
});
