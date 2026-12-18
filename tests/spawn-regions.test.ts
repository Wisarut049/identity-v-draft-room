import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { regionMapFor, regionPosition, regionAt, spawnRegionMaps } from '../src/domain/spawn-regions.ts';
import { currentGame } from '../src/domain/index.ts';
import { fixture, start, finishGame, send, withPlayers, expectCode } from './helpers.ts';

const expected: Record<string,number> = {'arms-factory':9,'sacred-heart-hospital':9,'red-church':9,'lakeside-village':12,'moonlit-river-park':12,'leos-memory':9,'eversleeping-town':10,'chinatown':9,'darkwoods':9};
const drafted = () => withPlayers(finishGame(start(fixture('bo1',p=>{p.config.spawnSelection=true;}))));
describe('Map-specific area selection from in-game reference images',()=>{
 it('ships all nine researched maps with correct counts, unique IDs, bounded non-overlapping regions and matching image dimensions',()=>{
  assert.deepEqual(Object.keys(spawnRegionMaps).sort(),Object.keys(expected).sort());
  for(const [id,count] of Object.entries(expected)) {
   const map=regionMapFor(id)!;assert.equal(map.regions.length,count,id);
   assert.ok(existsSync('public'+map.imagePath));const png=readFileSync('public'+map.imagePath);assert.equal(png.readUInt32BE(16),map.width);assert.equal(png.readUInt32BE(20),map.height);
   assert.equal(new Set(map.regions.map(z=>z.id)).size,count);
   for(const r of map.regions) {
    const [x,y,w,h]=r.rect as [number,number,number,number];assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=map.width&&y+h<=map.height);
    const position=regionPosition(map,r);assert.equal(regionAt(map,{x:position.x,y:position.y,floor:0})!.id,r.id);
    for(const o of map.regions.filter(o=>o.id!==r.id)){const [a,b,c,d]=o.rect as [number,number,number,number];assert.ok(Math.min(x+w,a+c)<=Math.max(x,a)||Math.min(y+h,b+d)<=Math.max(y,b),`${id} overlaps`);}
   }
  }
 });
 it('accepts every actual region, including zones ten and twelve, and rejects foreign or invented IDs',()=>{
  const base=drafted();const id=currentGame(base).records.find(r=>r.action==='pick')!.characterId!;
  for(const key of Object.keys(expected)) {
   let m=send(base,{type:'SET_SPAWN_MAP',gameNumber:1,mapId:key,reason:'Map selection'});const map=regionMapFor(key)!;
   assert.equal(currentGame(m).spawn!.layout,'regions');
   for(const zone of map.regions) {const position=regionPosition(map,zone);m=send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position});assert.deepEqual(currentGame(m).spawn!.positions[id],position);}
   for(const zoneId of [`${key}-13`,'another-map-01']) expectCode('INVALID_SPAWN_ZONE',()=>send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.5,y:.5,floor:0,zoneId}}));
  }
 });
 it('preserves Eversleeping’s elongated tenth region and non-selectable lower-right area; Red Church columns are staggered',()=>{
  const town=regionMapFor('eversleeping-town')!;
  assert.equal(regionAt(town,{x:.85,y:.3,floor:0})?.label,'10');
  assert.equal(regionAt(town,{x:.85,y:.8,floor:0}),undefined);
  const m=send(drafted(),{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'eversleeping-town',reason:'Test'});const id=currentGame(m).records.find(r=>r.action==='pick')!.characterId!;
  expectCode('INVALID_SPAWN_ZONE',()=>send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{x:.85,y:.8,floor:0}}));
  const church=regionMapFor('red-church')!;assert.equal(new Set(church.regions.slice(0,3).map(r=>r.rect[1])).size,3);
 });
 it('switching map clears areas and confirmations; Undo restores the original map and area IDs',()=>{
  let m=send(drafted(),{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'lakeside-village',reason:'Map'});
  const id=currentGame(m).records.find(r=>r.action==='pick')!.characterId!;const map=regionMapFor('lakeside-village')!;
  m=send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:regionPosition(map,map.regions[11]!)});const before=currentGame(m).spawn;
  m=send(m,{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'arms-factory',reason:'Change'});assert.deepEqual(currentGame(m).spawn!.positions,{});
  assert.deepEqual(currentGame(send(m,{type:'UNDO',reason:'Restore'})).spawn,before);
 });
 it('keeps unverified maps explicitly manual with floor support; does not invent region counts',()=>{
  for(const id of ['white-sand-street-asylum','golden-cave','kreiburg-racecourse','red-church-night','eversleeping-town-large'])assert.equal(regionMapFor(id),undefined);
  let m=send(drafted(),{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'golden-cave',reason:'Custom map'});assert.equal(currentGame(m).spawn!.layout,'free');
  const id=currentGame(m).records.find(r=>r.action==='pick')!.characterId!;const position={x:.23,y:.67,floor:2};m=send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position});assert.deepEqual(currentGame(m).spawn!.positions[id],position);
  expectCode('INVALID_SPAWN_ZONE',()=>send(m,{type:'PLACE_SPAWN',gameNumber:1,characterId:id,position:{...position,zoneId:'golden-cave-01'}}));
 });
});
