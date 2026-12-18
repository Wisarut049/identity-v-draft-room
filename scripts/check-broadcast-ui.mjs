import { build } from 'esbuild';
import { unlink, writeFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const temporary = path.resolve('.broadcast-check.mjs');
const source = `
import React from 'react';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import BroadcastBoard from './src/ui/BroadcastBoard';
import BroadcastEditor from './src/ui/BroadcastEditor';
import RuleEditor from './src/ui/RuleEditor';
import TeamLibrary from './src/ui/TeamLibrary';
import TournamentPanel from './src/ui/TournamentPanel';
import { loadPreset, sampleCatalog } from './src/domain/presets';
import { TeamPanel } from './src/ui/DraftApp';
import { fixture, send, start, finishGame, nextGame } from './tests/helpers';
import { defaultBroadcast } from './src/domain/broadcast';
import { publicMatch } from './src/domain/selectors';
const spectator = {role:'spectator',subject:'ui-check'} as const;
const b = defaultBroadcast();
assert.equal(b.renderMode,'artwork');
b.renderMode='3d'; // Old saved rooms must now render artwork too.
b.teams.A.logoPath='/images/maps/sacred-heart-hospital/scene-1.png';
b.teams.B.logoPath='/images/characters/survivor-01/artwork.png';
b.teams.A.survivorNames=['A-S1','A-S2','A-S3','A-S4'];b.teams.A.hunterName='A-H';
b.teams.B.survivorNames=['B-S1','B-S2','B-S3','B-S4'];b.teams.B.hunterName='B-H';
let match=send(fixture('bo3'),{type:'SET_BROADCAST',gameNumber:1,broadcast:b,reason:'UI fixture'});
match=assign(finishGame(start(match)));
function assign(m){
 const g=m.games[m.currentGameIndex];
 for(const teamId of ['A','B'] as const){
  const picks=g.records.filter(r=>r.action==='pick'&&r.team===teamId&&r.characterId);
  m=send(m,{type:'ASSIGN_PLAYERS',gameNumber:g.number,teamId,names:Object.fromEntries(picks.map((r,i)=>[r.characterId!,r.characterSide==='hunter'?b.teams[teamId].hunterName:b.teams[teamId].survivorNames[i]]))});
 }return m;
}
function check(m, survivor, hunter){
 const pub=publicMatch(m,spectator),g=pub.games[pub.currentGameIndex];
 const html=renderToStaticMarkup(<BroadcastBoard match={pub} game={g} locale='en' seconds={null} scene='draft'/>);
 const slots=[...html.matchAll(/data-slot="([^"]+)" data-team="([AB])"/g)];
 assert.deepEqual(slots.map(x=>[x[1],x[2]]),[["survivor-0",survivor],["survivor-1",survivor],["hunter-0",hunter],["survivor-2",survivor],["survivor-3",survivor]]);
 const header=[...html.matchAll(/data-team="([AB])" data-side="(survivor|hunter)"/g)];
 assert.deepEqual(header.map(x=>[x[1],x[2]]),[[survivor,'survivor'],[hunter,'hunter']]);
 for(let i=1;i<=4;i++)assert.ok(html.includes(survivor+'-S'+i));
 assert.ok(html.includes(hunter+'-H'));
 assert.ok(!html.includes('model-canvas')&&!html.includes('<canvas'));
 assert.equal((html.match(/class="character-artwork stage-character"/g)||[]).length,5);
 assert.equal((html.match(/data-ready="false"/g)||[]).length,5, 'Every locked image waits for decoded pixels before revealing');
 for(const id of ['A','B']){
  const panel=renderToStaticMarkup(<TeamPanel id={id} match={pub} game={g} locale='en' active={false} t={(th,en)=>en}/>);
  assert.ok(panel.includes('data-team="'+id+'" data-side="'+(id===survivor?'survivor':'hunter')+'"'));
  assert.ok(panel.includes(g.broadcast.teams[id].logoPath));
 }
 return html;
}
const first=check(match,'A','B');
match=assign(finishGame(nextGame(match)));
const second=check(match,'B','A');
const pub=publicMatch(match,spectator), game=pub.games[pub.currentGameIndex];
const lineup=renderToStaticMarkup(<BroadcastBoard match={pub} game={game} locale='en' seconds={null} scene='lineup'/>);
assert.ok(lineup.includes('scene-lineup'));
for(const name of ['B-S1','B-S2','B-S3','B-S4','A-H'])assert.ok(lineup.includes(name));
assert.deepEqual([...lineup.matchAll(/data-slot="([^"]+)"/g)].map(x=>x[1]),['survivor-0','survivor-1','survivor-2','survivor-3','hunter-0']);
const editors=[
 renderToStaticMarkup(<TeamLibrary locale='en'/>),
 renderToStaticMarkup(<BroadcastEditor match={pub} game={game} locale='en' t={(th,en)=>en} busy={false} save={async()=>true}/>),
 renderToStaticMarkup(<RuleEditor initial={loadPreset('bo3')} catalog={sampleCatalog} rulesOnly t={(th,en)=>en} busy={false} submitLabel='Save rules' onSubmit={async()=>{}}/>),
 renderToStaticMarkup(<TournamentPanel match={pub} game={game} role='admin' locale='en' busy={false} command={async()=>true}/>),
];
for(const html of editors) assert.ok(!/Reason|Enter a reason|change note/.test(html), 'Admin editors must not require a typed reason');
for(const name of ['Survivor reserve','Hunter reserve','Coach'])assert.ok(editors[0].includes(name));
assert.equal((editors[0].match(/class="roster-member /g)||[]).length,8);
assert.ok(!editors[1].match(/<button[^>]*disabled[^>]*>[^<]*Save broadcast/));
export const boards=[first,second,lineup];
console.log('UI regressions passed: legacy 3D settings render 2D; draft Hunter centered; lineup Survivors 2x2 left and Hunter right half; assigned names and logos follow both side assignments; team panels show matching logos.');
`;
try {
 await build({stdin:{contents:source,loader:'tsx',resolveDir:process.cwd()},outfile:temporary,bundle:true,platform:'node',format:'esm',packages:'external',jsx:'automatic'});
 const {boards}=await import(pathToFileURL(temporary).href);
 if(process.argv[2]){
  let html='<!doctype html><html><head><meta charset="utf-8"><style>body{margin:20px;background:#151923;color:white;font-family:sans-serif}'+await readFile('src/ui/broadcast.css','utf8')+'</style></head><body><h1>Artwork and logo containment check</h1><p>Game 1: A Survivors / B Hunter. Game 2: B Survivors / A Hunter.</p>'+boards.map((h,i)=>'<h2>Game '+(i+1)+'</h2>'+h).join('')+'<h2>390px container</h2><div style="width:390px">'+boards[1]+'</div></body></html>';
  html=html.replace(/<link[^>]*rel="preload"[^>]*>/g,'');
  const data={};
  for(const relative of new Set([...html.matchAll(/(?:src|href)="(\/images\/[^\"]+)"/g)].map(m=>m[1]))){
   const bytes=await readFile('public'+relative);data[relative]='data:image/'+(relative.endsWith('.png')?'png':relative.endsWith('.svg')?'svg+xml':'jpeg')+';base64,'+bytes.toString('base64');
   html=html.replaceAll('src="'+relative+'"','data-asset="'+relative+'"').replaceAll('href="'+relative+'"','data-asset-href="'+relative+'"');
  }
  html=html.replace('</body>','<script>const assets='+JSON.stringify(data)+';document.querySelectorAll("img[data-asset]").forEach(e=>e.src=assets[e.dataset.asset]);document.querySelectorAll("image[data-asset-href]").forEach(e=>e.setAttribute("href",assets[e.dataset.assetHref]));</script></body>');
  await writeFile(process.argv[2],html);
 }
} finally {await unlink(temporary).catch(()=>{});}
