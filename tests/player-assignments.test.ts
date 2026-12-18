import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { currentGame, publicMatch } from '../src/domain/index.ts';
import { regionMapFor, regionPosition } from '../src/domain/spawn-regions.ts';
import { playerNameFor } from '../src/domain/players.ts';
import { fixture, send, start, finishGame, expectCode, teamA, teamB, spectator, withPlayers, withScore, nextGame } from './helpers.ts';
import type { Match, TeamId } from '../src/domain/types.ts';
const drafted = () => finishGame(start(fixture('bo3',p=>{p.config.spawnSelection=true;})));
const payload = (m:Match,teamId:TeamId='A') => ({type:'ASSIGN_PLAYERS' as const,gameNumber:currentGame(m).number,teamId,names:Object.fromEntries(currentGame(m).records.filter(r=>r.action==='pick'&&r.team===teamId&&r.characterId).map((r,i)=>[r.characterId!,`${teamId}-Player-${i}`]))});
const map = (m:Match) => send(m,{type:'SET_SPAWN_MAP',gameNumber:currentGame(m).number,mapId:'sacred-heart-hospital',reason:'Map'});
describe('Post-draft character/player assignments and spawn zones',()=>{
 it('opens names after the final pick, blocks spawn and score until both teams confirm',()=>{
  let m=map(drafted());assert.equal(currentGame(m).players!.phase,'selecting');
  const id=Object.keys(payload(m).names)[0]!;
  expectCode('PLAYERS_INCOMPLETE',()=>send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.2,y:.2,floor:0}},teamA));
  expectCode('PLAYERS_INCOMPLETE',()=>send(m,{type:'RECORD_SCORE',gameNumber:1,scores:{A:0,B:0},reason:'Result'}));
  expectCode('PLAYERS_INCOMPLETE',()=>send(m,{type:'SKIP_SPAWN',gameNumber:1,reason:'Skip'}));
  m=send(m,payload(m),teamA);assert.equal(currentGame(m).players!.phase,'selecting');
  m=send(m,payload(m,'B'),teamB);assert.equal(currentGame(m).players!.phase,'locked');assert.equal(m.audit.at(-1)!.kind,'ASSIGN_PLAYERS');
 });
 it('denies pre-draft, opposing-team, spectator and stale-game assignments',()=>{
  const m=drafted(),p=payload(m);
  expectCode('DRAFT_INCOMPLETE',()=>send(start(),p,teamA));
  expectCode('FORBIDDEN',()=>send(m,p,teamB));expectCode('FORBIDDEN',()=>send(m,p,spectator));
  expectCode('GAME_CHANGED',()=>send(m,{...p,gameNumber:2},teamA));
 });
 it('rejects missing/extra characters, blank/oversized names and duplicate names atomically',()=>{
  const m=drafted(),p=payload(m),ids=Object.keys(p.names);
  expectCode('PLAYER_ASSIGNMENT_INVALID',()=>send(m,{...p,names:{[ids[0]!]: 'Only one'}},teamA));
  const wrong={...p.names};delete wrong[ids[0]!];wrong['hunter-01']='Intruder';expectCode('PLAYER_ASSIGNMENT_INVALID',()=>send(m,{...p,names:wrong},teamA));
  for(const name of [' ', 'A'.repeat(51)])expectCode('INVALID_INPUT',()=>send(m,{...p,names:{...p.names,[ids[0]!]:name}},teamA));
  expectCode('DUPLICATE_PLAYER',()=>send(m,{...p,names:{...p.names,[ids[0]!]: 'MINT',[ids[1]!]: ' mint '}},teamA));
  assert.deepEqual(currentGame(m).players!.names,{});
 });
 it('stores names against character IDs, publishes to viewers and locks confirmed teams',()=>{
  let m=drafted();const p=payload(m),ids=Object.keys(p.names);p.names[ids[0]!]='VEGA';p.names[ids[1]!]='MINT';m=send(m,p,teamA);
  assert.equal(playerNameFor(currentGame(m),ids[0]!), 'VEGA');assert.equal(publicMatch(m,spectator).games[0]!.players!.names[ids[1]!],'MINT');
  expectCode('PLAYERS_LOCKED',()=>send(m,p,teamA));
  const undone=send(m,{type:'UNDO',reason:'Correction'});assert.deepEqual(currentGame(undone).players!.names,{});assert.equal(undone.audit.at(-1)!.kind,'UNDO');
 });
 it('uses the map area IDs, canonicalises coordinates and rejects shared areas and extra floors',()=>{
  let m=map(withPlayers(drafted()));const ids=Object.keys(currentGame(m).players!.names);
  const regions=regionMapFor('sacred-heart-hospital')!;
  const position=regionPosition(regions,regions.regions[0]!);
  const p={type:'PLACE_SPAWN' as const,gameNumber:1,characterId:ids[0]!,position:{...position,x:.99,y:.99}};
  m=send(m,p);assert.deepEqual(currentGame(m).spawn!.positions[ids[0]!],position);
  expectCode('SPAWN_OCCUPIED',()=>send(m,{...p,characterId:ids[1]!}));
  expectCode('INVALID_FLOOR',()=>send(m,{...p,characterId:ids[1]!,position:{...position,floor:1}}));
  expectCode('INVALID_SPAWN_ZONE',()=>send(m,{...p,position:{x:1,y:1,floor:0}}));
 });
 it('Admin reopening preserves name suggestions, clears spawns and confirmations, supports Undo, and denies teams',()=>{
  let m=map(withPlayers(drafted()));const id=Object.keys(currentGame(m).players!.names)[0]!;
  m=send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.2,y:.2,floor:0}});const before=currentGame(m);
  expectCode('FORBIDDEN',()=>send(m,{type:'REOPEN_PLAYERS',gameNumber:1,reason:'Change'},teamA));
  const reopened=send(m,{type:'REOPEN_PLAYERS',gameNumber:1,reason:'Substitute player'});
  assert.equal(currentGame(reopened).players!.phase,'selecting');assert.deepEqual(currentGame(reopened).players!.names,before.players!.names);assert.deepEqual(currentGame(reopened).spawn!.positions,{});
  assert.deepEqual(currentGame(send(reopened,{type:'UNDO',reason:'Restore'})),before);
  m=withScore(send(m,{type:'SKIP_SPAWN',gameNumber:1,reason:'Confirmed in game'}));expectCode('SCORE_LOCKED',()=>send(m,{type:'REOPEN_PLAYERS',gameNumber:1,reason:'Change'}));
 });
 it('clears mappings on reset and next game, with names following actual sides after swap',()=>{
  let m=map(withPlayers(drafted()));m=withScore(send(m,{type:'SKIP_SPAWN',gameNumber:1,reason:'Confirmed'}));
  assert.equal(currentGame(send(m,{type:'RESET_GAME',reason:'Redraft'})).players,undefined);
  m=finishGame(nextGame(m));assert.equal(currentGame(m).sides.hunter,'A');assert.deepEqual(currentGame(m).players!.names,{});
  m=withPlayers(m);const hunter=currentGame(m).records.find(r=>r.action==='pick'&&r.characterSide==='hunter')!;
  assert.equal(playerNameFor(currentGame(m),hunter.characterId!), 'A-Player-1');
 });
 it('preserves old-room name fallback and free-map coordinates until Admin reopens',()=>{
  const m=drafted();const g=currentGame(m);delete g.players;g.broadcast={eventName:'',roundLabel:'',mapName:'',mapImagePath:'',backgroundPath:'',showScores:false,characterArt:{},teams:{A:{logoPath:'',wins:0,draws:0,survivorNames:['OLD','','',''],hunterName:''},B:{logoPath:'',wins:0,draws:0,survivorNames:['','','',''],hunterName:'H'}}};
  g.spawn={mapId:'sacred-heart-hospital',phase:'selecting',positions:{},lockedTeams:[]};const id=g.records.find(r=>r.action==='pick'&&r.characterSide==='survivor')!.characterId!;
  assert.equal(playerNameFor(g,id),'OLD');const n=send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.23,y:.61,floor:0}});assert.equal(currentGame(n).spawn!.positions[id]!.x,.23);
 });
});
