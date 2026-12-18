import { build } from 'esbuild';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

// A visual reference only: no room tokens, network requests or fake server.
const modulePath = path.resolve('.broadcast-preview.mjs');
const entry = `
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import BroadcastBoard from './src/ui/BroadcastBoard';
import { createMatch, dispatch, currentStep, availableCharacters, publicMatch, loadPreset, sampleCatalog } from './src/domain/index.ts';
import { regionMapFor, regionPosition } from './src/domain/spawn-regions.ts';
import maps from './src/data/maps.json';
import { defaultBroadcast } from './src/domain/broadcast.ts';
const admin = { role: 'admin', subject: 'offline-preview' } as const;
const viewer = { role: 'spectator', subject: 'offline-preview' } as const;
const preset = loadPreset('bo1');
preset.config.teams.A.name = 'ZODIAC'; preset.config.teams.B.name = 'NOCTURNE';
preset.rules.timer.enabled = false;
let match = createMatch({ id: 'offline-preview', ...preset, catalog: sampleCatalog }, 1800000000000);
const b = defaultBroadcast(); b.mapId = 'sacred-heart-hospital'; b.mapName = 'Sacred Heart Hospital'; b.mapImagePath = '/images/maps/sacred-heart-hospital/scene-1.png'; b.roundLabel = 'EXHIBITION · SAMPLE MATCH'; b.showScores = true;
b.teams.A.survivorNames = ['STELLA', 'ORBIT', 'VEGA', 'MINT']; b.teams.B.hunterName = 'ECLIPSE';
match = dispatch(match, { type: 'SET_BROADCAST', gameNumber: 1, broadcast: b, reason: 'Offline preview', expectedRevision: match.revision }, admin, { now: match.updatedAt + 1 });
const snapshots = [match];
match = dispatch(match, { type: 'START_MATCH', expectedRevision: match.revision }, admin, { now: match.updatedAt + 1 }); snapshots.push(match);
while (currentStep(match)) {
  const step = currentStep(match)!;
  const preferred = step.characterSide === 'hunter' ? ['hunter-06'] : ['survivor-17', 'survivor-15', 'survivor-12', 'survivor-14'];
  const available = availableCharacters(match, step.characterSide);
  const characterId = (step.action === 'pick' ? available.find(c => preferred.includes(c.id)) : undefined)?.id ?? available[0]!.id;
  match = dispatch(match, { type: 'ADMIN_LOCK', characterId, reason: 'Offline sample', expectedRevision: match.revision }, admin, { now: match.updatedAt + 1 }); snapshots.push(match);
}
const draftFrames = snapshots.map((m, i) => '<div class="sample-frame" '+ (i ? 'hidden' : '') +'>' + renderToStaticMarkup(<BroadcastBoard match={publicMatch(m, viewer)} game={m.games[0]!} locale="th" seconds={m.games[0]!.turn ? 45 : null} scene="draft"/>) + '</div>');
const spawnFrames = [];
for(const teamId of ['A','B'] as const) {
 const picks=match.games[0]!.records.filter(r=>r.action==='pick'&&r.team===teamId&&r.characterId);
 match=dispatch(match,{type:'ASSIGN_PLAYERS',gameNumber:1,teamId,names:Object.fromEntries(picks.map((r,i)=>[r.characterId!,teamId==='A'?b.teams.A.survivorNames[i]:b.teams.B.hunterName])),expectedRevision:match.revision},admin,{now:match.updatedAt+1});
}
const picked = match.games[0]!.records.filter(r => r.action === 'pick');
for (const map of maps.filter(m=>regionMapFor(m.id))) {
 match=dispatch(match,{type:'SET_SPAWN_MAP',gameNumber:1,mapId:map.id,reason:'Offline map sample',expectedRevision:match.revision},admin,{now:match.updatedAt+1});
 const regions=regionMapFor(map.id)!;
 const indices=[0,regions.regions.length-3,regions.regions.length-2,regions.regions.length-1,4];
 if(map.id==='eversleeping-town')indices.splice(0,5,0,6,7,8,9);
 for (const [i, record] of picked.entries()) match = dispatch(match, { type: 'PLACE_SPAWN', gameNumber: 1, characterId: record.characterId!, position: regionPosition(regions,regions.regions[indices[i]!]!), expectedRevision: match.revision }, admin, {now:match.updatedAt+1});
 spawnFrames.push('<div class="sample-frame" data-map="'+map.id+'" data-map-name="'+map.name.th+'" hidden>'+renderToStaticMarkup(<BroadcastBoard match={publicMatch(match,viewer)} game={match.games[0]!} locale="th" seconds={null} scene="spawn"/>)+'</div>');
}
for (const teamId of ['A','B'] as const) match=dispatch(match,{type:'LOCK_SPAWNS',gameNumber:1,teamId,expectedRevision:match.revision},admin,{now:match.updatedAt+1});
const lineup='<div class="sample-frame" hidden>'+renderToStaticMarkup(<BroadcastBoard match={publicMatch(match,viewer)} game={match.games[0]!} locale="th" seconds={null} scene="lineup"/>)+'</div>';
export const frames=[...draftFrames,...spawnFrames,lineup];

`;
try {
  await build({ stdin: { contents: entry, loader: 'tsx', resolveDir: process.cwd() }, outfile: modulePath, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic' });
  const { frames } = await import(pathToFileURL(modulePath).href);
  let html = `<!doctype html><html lang="th"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>THE MANOR — Broadcast preview</title><style>
*{box-sizing:border-box}body{margin:0;background:#0e1219;color:#e5e5e2;font-family:Arial,sans-serif}main{max-width:1600px;margin:auto;padding:20px}h1{font-size:20px;margin:0 0 8px}p{font-size:13px;color:#a2aec0;line-height:1.7;margin:0 0 14px}nav{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:14px 0}button{background:#242b35;border:1px solid #58616e;color:#e5edf8;border-radius:5px;padding:10px 14px;cursor:pointer}button:disabled{opacity:.4}button:focus-visible{outline:2px solid #f4d997;outline-offset:3px}#counter{font-size:13px}#screens{background:repeating-conic-gradient(#19202b 0% 25%,#121825 0% 50%) 50%/24px 24px}.sample-frame[hidden]{display:none}svg{vertical-align:middle}.unchanged-pick .stage-figure{animation:none!important}.unchanged-pick .lock-reveal{display:none}#screens.expanded{min-width:1100px}.screen-scroll{overflow:auto}#play{border-color:#ac9575;color:#eadbc4}button[aria-pressed="true"]{border-color:#c4b496}button,select{font-family:inherit}select{background:#19202b;color:#e5edf8;border:1px solid #58616e;border-radius:5px;padding:10px}@media(max-width:600px){main{padding:12px}h1{font-size:17px}nav{gap:7px}button{padding:9px 11px;font-size:12px}}
${await readFile('src/ui/broadcast.css', 'utf8')}
</style></head><body><main><h1>THE MANOR · ตัวอย่างหน้าถ่ายทอดสด · 2026.12.04-r2</h1><p>ตัวอย่างออฟไลน์สำหรับดูรูปแบบหน้าจอ ไม่มีการเชื่อมต่อห้องแข่งจริง • ภาพตัวละครจากทางการ • กด “เล่นลำดับดราฟต์” เพื่อดูแอนิเมชัน · ชื่อทีมและผู้เล่นในไฟล์นี้เป็นตัวอย่าง · ภาพ 2D พร้อมแอนิเมชันเหมือนเว็บจริง · ดราฟต์ฮันตรงกลาง · รูปรวมเซอร์ 2×2 ซ้าย / ฮันครึ่งขวา พร้อมชื่อผู้เล่น</p><nav><button id="play" aria-pressed="false">เล่นลำดับดราฟต์</button><button id="replay">เล่นแอนิเมชันอีกครั้ง</button><button id="draftScene">หน้าดราฟต์</button><button id="spawnScene">จุดเกิด</button><select id="mapScene" aria-label="แผนที่จุดเกิด"></select><button id="lineupScene">รูปรวมตัวละคร</button><button id="prev">ย้อน</button><button id="next">เทิร์นถัดไป</button><span id="counter" role="status"></span><button id="motion" aria-pressed="true">แอนิเมชัน: เปิด</button><button id="background">เปิด/ปิดฉากหลัง</button><button id="theme">สลับธีม</button><button id="zoom" aria-pressed="false">ขยายเวที</button></nav><div class="screen-scroll"><div id="screens">${frames.join('')}</div></div><p style="margin-top:14px">เขตเลือกเกิดแยกตามแมพ 9/10/12 เขต พร้อมชื่อผู้เล่น · ตอนดราฟต์: Survivor 2–Hunter–Survivor 2 · หน้ารูปรวม: Survivor 2×2 ซ้าย / Hunter ครึ่งขวา — เวทีโทนเทาอมฟ้าและทองหม่น แสงฐานนุ่ม แอนิเมชันล็อกตัวละครและเปลี่ยนเทิร์น · ลำดับเลือกและจำนวนแบนยังอ่านจากกฎที่ Admin ตั้ง · มือถือกดขยายเวทีแล้วเลื่อนดูได้</p></main><script>
const frames=[...document.querySelectorAll('.sample-frame')];
const spawnStart=frames.findIndex(f=>f.dataset.map);
const mapSelect=document.querySelector('#mapScene');
frames.forEach((f,i)=>{if(f.dataset.map){const o=document.createElement('option');o.value=i;o.textContent=f.dataset.mapName;mapSelect.append(o);}});
mapSelect.onchange=()=>{pause();index=Number(mapSelect.value);update();};
let index=frames.length-1, shown=-1, playback=null;
const prev=document.querySelector('#prev'), next=document.querySelector('#next'), play=document.querySelector('#play');
function update(){
  const previous=new Map(shown<0?[]:[...frames[shown].querySelectorAll('[data-slot]')].map(el=>[el.dataset.slot,el.dataset.event]));
  frames[index].querySelectorAll('[data-slot]').forEach(el=>el.classList.toggle('unchanged-pick',!!el.dataset.event&&previous.get(el.dataset.slot)===el.dataset.event&&frames[shown]?.querySelector('.broadcast-board')?.className===frames[index].querySelector('.broadcast-board')?.className));
  frames.forEach((f,i)=>f.hidden=i!==index);
  shown=index;
  if(frames[index].dataset.map)mapSelect.value=String(index);
  document.querySelector('#counter').textContent=(index+1)+' / '+frames.length;
  prev.disabled=index===0;next.disabled=index===frames.length-1;
}
document.querySelector('#replay').onclick=()=>{const board=frames[index];board.querySelectorAll('.unchanged-pick').forEach(el=>el.classList.remove('unchanged-pick'));board.querySelectorAll('.artwork-reveal').forEach(el=>el.dataset.ready='false');requestAnimationFrame(()=>requestAnimationFrame(()=>board.querySelectorAll('.artwork-reveal').forEach(el=>el.dataset.ready='true')));};
document.querySelector('#draftScene').onclick=()=>{pause();index=spawnStart-1;update();};
document.querySelector('#spawnScene').onclick=()=>{pause();index=Number(mapSelect.value);update();};
document.querySelector('#lineupScene').onclick=()=>{pause();index=frames.length-1;update();};
function pause(){clearInterval(playback);playback=null;play.textContent='เล่นลำดับดราฟต์';play.setAttribute('aria-pressed','false');}
prev.onclick=()=>{pause();index--;update()};next.onclick=()=>{pause();index++;update()};
play.onclick=()=>{
  if(playback!==null){pause();return;}
  if(index===frames.length-1){index=0;update();}
  play.textContent='หยุดชั่วคราว';play.setAttribute('aria-pressed','true');
  playback=setInterval(()=>{index++;update();if(index===frames.length-1)pause();},2400);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.querySelector('#background').onclick=()=>document.querySelectorAll('.broadcast-board').forEach(b=>{b.classList.toggle('transparent-stage');const scene=b.querySelector('.broadcast-scenery');if(scene)scene.hidden=b.classList.contains('transparent-stage')});
document.querySelector('#theme').onclick=()=>document.querySelectorAll('.broadcast-board').forEach(b=>{b.classList.toggle('theme-light');b.classList.toggle('theme-dark')});
document.querySelector('#motion').onclick=e=>{const enabled=e.currentTarget.getAttribute('aria-pressed')!=='true';e.currentTarget.setAttribute('aria-pressed',String(enabled));e.currentTarget.textContent='แอนิเมชัน: '+(enabled?'เปิด':'ปิด');document.querySelectorAll('.broadcast-board').forEach(b=>b.classList.toggle('motion-off',!enabled));};
document.querySelector('#zoom').onclick=e=>{const expanded=document.querySelector('#screens').classList.toggle('expanded');e.currentTarget.setAttribute('aria-pressed',String(expanded));e.currentTarget.textContent=expanded?'พอดีหน้าจอ':'ขยายเวที';};
update();
</script></body></html>`;
  html = html.replace(/<link[^>]*rel="preload"[^>]*>/g, '');
  const embeddedAssets = {};
  for (const relative of new Set([...html.matchAll(/(?:src|href)="(\/images\/[^\"]+)"/g)].map(m => m[1]))) {
    const data = await readFile('public' + relative);
    const mime = relative.endsWith('.svg') ? 'image/svg+xml' : relative.endsWith('.png') ? 'image/png' : relative.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
    embeddedAssets[relative] = 'data:' + mime + ';base64,' + data.toString('base64');
    html = html.replaceAll('src="' + relative + '"', 'data-asset="' + relative + '"').replaceAll('href="' + relative + '"', 'data-asset-href="' + relative + '"');
  }
  html = html.replace('</body>', '<script>const assets=' + JSON.stringify(embeddedAssets) + ';document.querySelectorAll("img[data-asset]").forEach(img=>{if(img.classList.contains("spawn-map-image"))img.onload=()=>img.parentElement.style.aspectRatio=img.naturalWidth/img.naturalHeight;img.src=assets[img.dataset.asset]});document.querySelectorAll("image[data-asset-href]").forEach(img=>img.setAttribute("href",assets[img.dataset.assetHref]));</script></body>');
  await writeFile('BROADCAST_PREVIEW.html', html.replaceAll('data-ready="false"', 'data-ready="true"'));
  console.log('Created BROADCAST_PREVIEW.html (' + frames.length + ' draft states; no external assets)');
} finally { await unlink(modulePath).catch(() => {}); }
