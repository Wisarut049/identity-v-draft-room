import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { loadPreset } from "../src/domain/presets.ts";
import { regionMapFor, regionPosition } from "../src/domain/spawn-regions.ts";
import { editorMembers, withMembers } from "../src/domain/roster.ts";
import { defaultBroadcast } from "../src/domain/broadcast.ts";
import type { AccessRole, CommandPayload, RoomView } from "../src/domain/types.ts";
import type { ClientMessage, CreatedRoom, RoomState, ServerMessage, Setup } from "../src/shared/protocol.ts";

let mf: Miniflare;
let directory: string;
let script: string;
const base = "https://manor.test";
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const token = (room: CreatedRoom, role: AccessRole) => new URLSearchParams(new URL(room.links[role]).hash.slice(1)).get("token")!;
function runtime() {
  return new Miniflare(convertV4MiniflareOptions({ name: "idv-tests", modules: true, scriptPath: script, compatibilityDate: "2026-11-08", durableObjects: { ROOMS: { className: "DraftRoom", useSQLite: true } }, resourcePersistencePath: join(directory, "storage"), serviceBindings: { ASSETS: () => new Response("asset") } }));
}
before(async () => {
  directory = await mkdtemp(join(process.cwd(), ".test-worker-")); script = join(directory, "worker.mjs");
  await build({ entryPoints: ["worker/index.ts"], outfile: script, bundle: true, format: "esm", platform: "browser", external: ["cloudflare:workers"], target: "es2022" });
  mf = runtime();
});
after(async () => { await mf?.dispose(); if (directory) await rm(directory, { recursive: true, force: true }); });
async function create(setup: Setup = { preset: "bo1" }): Promise<CreatedRoom> {
  const response = await mf.dispatchFetch(`${base}/api/rooms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(setup) });
  assert.equal(response.status, 201, await response.clone().text());
  return response.json() as Promise<CreatedRoom>;
}
async function view(room: CreatedRoom, role: AccessRole = "admin"): Promise<RoomView> {
  const response = await mf.dispatchFetch(`${base}/api/rooms/${room.roomId}`, { headers: { Authorization: `Bearer ${token(room, role)}` } });
  assert.equal(response.status, 200);
  return ((await response.json()) as RoomState).state;
}
async function post(room: CreatedRoom, role: AccessRole, message: ClientMessage) {
  const response = await mf.dispatchFetch(`${base}/api/rooms/${room.roomId}/command`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token(room, role)}` }, body: JSON.stringify(message) });
  return { status: response.status, body: await response.json() as any };
}
async function envelope(room: CreatedRoom, command: CommandPayload): Promise<ClientMessage & { type: "command" }> {
  const state = await view(room);
  return { type: "command", requestId: crypto.randomUUID(), matchId: state.match.id, command: { ...command, expectedRevision: state.match.revision } };
}
async function command(room: CreatedRoom, role: AccessRole, payload: CommandPayload) {
  const result = await post(room, role, await envelope(room, payload));
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.type, "ack");
  return result.body;
}
async function socket(room: CreatedRoom, role: AccessRole) {
  const response = await mf.dispatchFetch(`${base}/api/rooms/${room.roomId}/ws`, { headers: { Upgrade: "websocket", "Sec-WebSocket-Protocol": `idv-draft-v1, token.${token(room, role)}` } });
  assert.equal(response.status, 101);
  const ws = response.webSocket!;
  const events: ServerMessage[] = [];
  ws.addEventListener("message", event => events.push(JSON.parse(String(event.data))));
  ws.accept();
  async function until(predicate: (event: ServerMessage) => boolean): Promise<ServerMessage> {
    for (let n = 0; n < 100; n++) { const event = events.findLast(predicate); if (event) return event; await delay(20); }
    throw new Error(`WebSocket event not received: ${JSON.stringify(events)}`);
  }
  await until(event => event.type === "state");
  return { ws, events, until };
}

describe("Cloudflare HTTP + Durable Objects + WebSocket", () => {
  it("broadcast edits are Admin-only, synchronized, durable and undoable after restart", async () => {
    const room = await create();
    const broadcast = defaultBroadcast(); broadcast.mapName = "Sacred Heart Hospital";
    broadcast.teams.A.survivorNames[0] = "Mint";
    const payload = { type: "SET_BROADCAST" as const, gameNumber: 1, broadcast, reason: "Prepare broadcast" };
    const denied = await post(room, "teamA", await envelope(room, payload));
    assert.equal(denied.body.error.code, "FORBIDDEN");
    const audience = await socket(room, "spectator");
    try {
      await command(room, "admin", payload);
      const update = await audience.until(e => e.type === "state" && e.state.match.revision === 1) as RoomState;
      assert.equal(update.state.match.games[0]!.broadcast?.teams.A.survivorNames[0], "Mint");
    } finally { audience.ws.close(); }
    await mf.dispose(); mf = runtime();
    assert.equal((await view(room, "spectator")).match.games[0]!.broadcast?.mapName, "Sacred Heart Hospital");
    await command(room, "admin", { type: "UNDO", reason: "Restore default graphic" });
    const restored = await view(room, "spectator");
    assert.equal(restored.match.games[0]!.broadcast, undefined);
    assert.equal(restored.match.audit.at(-2)?.kind, "SET_BROADCAST");
  });
  it("creates four distinct, role-scoped links without signup", async () => {
    const room = await create();
    assert.equal(new Set(Object.values(room.links)).size, 4);
    assert.ok(Object.values(room.links).every(link => new URL(link).search === "" && new URL(link).hash.includes("token=")));
    const state = await view(room, "spectator");
    assert.equal(state.match.status, "waiting");
    for (const role of ["admin", "teamA", "teamB", "spectator"] as const) assert.equal(JSON.stringify(state).includes(token(room, role)), false);
    assert.equal(JSON.stringify(state).includes("tokenHash"), false);
    assert.equal(JSON.stringify(state).includes("undoStack"), false);
  });
  it("Admin can retrieve the same invitations later, while teams cannot", async () => {
    const room = await create();
    const request = (role: AccessRole) => mf.dispatchFetch(`${base}/api/rooms/${room.roomId}/links`, { headers: { Authorization: `Bearer ${token(room, role)}` } });
    assert.deepEqual(await (await request("admin")).json(), room);
    const rejected = await request("teamA");
    assert.equal(rejected.status, 400);
    assert.equal((await rejected.json() as any).error.code, "FORBIDDEN");
  });
  it("rejects missing, invalid, and other-room tokens", async () => {
    const one = await create(), two = await create();
    for (const value of ["", "not-a-token", token(two, "admin")]) {
      const response = await mf.dispatchFetch(`${base}/api/rooms/${one.roomId}`, { headers: { Authorization: `Bearer ${value}` } });
      assert.equal(response.status, 401);
    }
  });
  it("rejects untrusted origins and oversized HTTP payloads", async () => {
    const origin = await mf.dispatchFetch(`${base}/api/rooms`, { method: "POST", headers: { Origin: "https://evil.test", "Content-Type": "application/json" }, body: '{"preset":"bo1"}' });
    assert.equal(origin.status, 403);
    const big = await mf.dispatchFetch(`${base}/api/rooms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preset: "bo1", extra: "x".repeat(132000) }) });
    assert.equal((await big.json() as any).error.code, "PAYLOAD_TOO_LARGE");
  });
  it("validates rules before creating a room", async () => {
    const preset = loadPreset("bo1"); preset.rules.steps.pop();
    const result = await mf.dispatchFetch(`${base}/api/rooms`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ config: preset.config, rules: preset.rules }) });
    assert.equal(result.status, 400);
    assert.equal((await result.json() as any).error.code, "INVALID_RULES");
  });
  it("synchronizes four WebSocket viewers while hiding provisional choices", async () => {
    const room = await create();
    const clients = await Promise.all((["admin", "teamA", "teamB", "spectator"] as const).map(role => socket(room, role)));
    try {
      await command(room, "admin", { type: "START_MATCH" });
      await command(room, "teamB", { type: "SELECT_CHARACTER", characterId: "survivor-01" });
      const states = await Promise.all(clients.map(c => c.until(e => e.type === "state" && e.state.match.revision === 2))) as RoomState[];
      assert.equal(states[0]!.state.match.games[0]!.turn!.selection!.characterId, "survivor-01");
      assert.equal(states[1]!.state.match.games[0]!.turn!.selection, null);
      assert.equal(states[2]!.state.match.games[0]!.turn!.selection!.characterId, "survivor-01");
      assert.equal(states[3]!.state.match.games[0]!.turn!.selection, null);
      const confirm = await envelope(room, { type: "CONFIRM_SELECTION" });
      clients[2]!.ws.send(JSON.stringify(confirm));
      await clients[2]!.until(e => e.type === "ack" && e.requestId === confirm.requestId);
      const committed = await Promise.all(clients.map(c => c.until(e => e.type === "state" && e.state.match.revision === 3))) as RoomState[];
      assert.ok(committed.every(s => s.state.match.games[0]!.records[0]!.characterId === "survivor-01"));
    } finally { clients.forEach(client => client.ws.close()); }
  });
  it("rejects wrong roles, turns, and client-triggered TIMEOUT", async () => {
    const room = await create();
    let result = await post(room, "spectator", await envelope(room, { type: "START_MATCH" }));
    assert.equal(result.body.error.code, "FORBIDDEN");
    await command(room, "admin", { type: "START_MATCH" });
    result = await post(room, "teamA", await envelope(room, { type: "SELECT_CHARACTER", characterId: "survivor-01" }));
    assert.equal(result.body.error.code, "WRONG_TURN");
    result = await post(room, "admin", await envelope(room, { type: "TIMEOUT" }));
    assert.equal(result.body.error.code, "FORBIDDEN");
    assert.equal((await view(room)).match.revision, 1);
  });
  it("makes retried Confirm idempotent and rejects reused IDs with changed content", async () => {
    const room = await create();
    await command(room, "admin", { type: "START_MATCH" });
    await command(room, "teamB", { type: "SELECT_CHARACTER", characterId: "survivor-01" });
    const message = await envelope(room, { type: "CONFIRM_SELECTION" });
    const first = await post(room, "teamB", message), retry = await post(room, "teamB", message);
    assert.equal(first.body.replayed, false); assert.equal(retry.body.replayed, true);
    assert.equal((await view(room)).match.games[0]!.records.length, 1);
    const changed = await post(room, "teamB", { ...message, command: { type: "SELECT_CHARACTER", characterId: "survivor-02", expectedRevision: message.command.expectedRevision } });
    assert.equal(changed.body.error.code, "REQUEST_ID_REUSED");
  });
  it("serializes competing commands so only one revision wins", async () => {
    const room = await create(); await command(room, "admin", { type: "START_MATCH" });
    const one = await envelope(room, { type: "SELECT_CHARACTER", characterId: "survivor-01" });
    const two = { ...one, requestId: crypto.randomUUID(), command: { ...one.command, characterId: "survivor-02" } } as ClientMessage;
    const results = await Promise.all([post(room, "teamB", one), post(room, "teamB", two)]);
    assert.equal(results.filter(r => r.status === 200).length, 1);
    assert.equal(results.find(r => r.status !== 200)!.body.error.code, "STALE_REVISION");
  });
  it("new connections receive all changes made while they were offline", async () => {
    const room = await create(); const old = await socket(room, "spectator"); old.ws.close();
    await command(room, "admin", { type: "START_MATCH" }); await command(room, "admin", { type: "ADMIN_LOCK", characterId: "survivor-01", reason: "Disconnected team" });
    const rejoined = await socket(room, "spectator");
    try { const state = rejoined.events.find(e => e.type === "state") as RoomState; assert.equal(state.state.match.games[0]!.records.length, 1); assert.equal(state.state.match.revision, 2); }
    finally { rejoined.ws.close(); }
  });
  it("resolves timeout with no connected clients and persists wait_admin", async () => {
    const preset = loadPreset("bo1"); preset.rules.timer.seconds = 1;
    const room = await create({ config: preset.config, rules: preset.rules });
    await command(room, "admin", { type: "START_MATCH" });
    let state = await view(room);
    for (let n = 0; n < 40 && !state.match.games[0]!.turn!.awaitingAdmin; n++) { await delay(100); state = await view(room); }
    assert.equal(state.match.games[0]!.turn!.awaitingAdmin, true);
    assert.equal(state.match.audit.at(-1)!.kind, "TIMEOUT");
    assert.equal(state.match.revision, 2);
  });
  it("uses secure random timeout from the valid pool", async () => {
    const preset = loadPreset("bo1"); preset.rules.timer = { enabled: true, seconds: 1, onTimeout: "random" };
    const room = await create({ config: preset.config, rules: preset.rules }); await command(room, "admin", { type: "START_MATCH" });
    let state = await view(room);
    for (let n = 0; n < 40 && state.match.games[0]!.records.length === 0; n++) { await delay(100); state = await view(room); }
    const record = state.match.games[0]!.records[0]!;
    assert.equal(record.source, "timeout"); assert.equal(record.characterSide, "survivor"); assert.ok(record.characterId?.startsWith("survivor-"));
    const rules = state.match.rules; rules.timer.enabled = false;
    await command(room, "admin", { type: "EDIT_RULES", rules, reason: "End timer test" });
  });
  it("persists state, Undo and idempotency receipts across runtime restart", async () => {
    const room = await create(); await command(room, "admin", { type: "START_MATCH" });
    const message = await envelope(room, { type: "ADMIN_LOCK", characterId: "survivor-01", reason: "Persistence test" });
    await post(room, "admin", message);
    await mf.dispose(); mf = runtime();
    const restored = await view(room);
    assert.equal(restored.match.games[0]!.records[0]!.characterId, "survivor-01");
    assert.equal((await post(room, "admin", message)).body.replayed, true);
    await command(room, "admin", { type: "UNDO", reason: "Undo after restart" });
    assert.equal((await view(room)).match.games[0]!.records.length, 0);
  });
  it("creates a fresh match with the same links and rejects old-match commands", async () => {
    const room = await create(); const state = await view(room);
    const oldCommand = await envelope(room, { type: "START_MATCH" });
    const result = await post(room, "admin", { type: "new_match", requestId: crypto.randomUUID(), matchId: state.match.id, expectedRevision: state.match.revision, setup: { preset: "bo3" }, reason: "Next fixture" });
    assert.equal(result.status, 200);
    const next = await view(room, "teamA"); assert.notEqual(next.match.id, state.match.id); assert.equal(next.match.config.format, "Bo3");
    assert.equal((await post(room, "admin", oldCommand)).body.error.code, "MATCH_CHANGED");
  });
  it("archives previous matches for Admin without leaking access secrets", async () => {
    const room = await create(); await command(room, "admin", { type: "START_MATCH" });
    const old = await view(room);
    await post(room, "admin", { type: "new_match", requestId: crypto.randomUUID(), matchId: old.match.id, expectedRevision: old.match.revision, setup: { preset: "bo1" }, reason: "Archive test" });
    const endpoint = `${base}/api/rooms/${room.roomId}/archives`;
    const listed = await mf.dispatchFetch(endpoint, { headers: { Authorization: `Bearer ${token(room, "admin")}` } });
    const list = await listed.json() as any;
    assert.equal(list.matches[0].id, old.match.id);
    const saved = await mf.dispatchFetch(`${endpoint}/${old.match.id}`, { headers: { Authorization: `Bearer ${token(room, "admin")}` } });
    const data = await saved.json() as any;
    assert.equal(data.match.audit.at(-1).kind, "MATCH_REPLACED");
    assert.equal(data.match.undoStack, undefined);
    assert.ok(!JSON.stringify(data).includes("tokenHash"));
    const denied = await mf.dispatchFetch(endpoint, { headers: { Authorization: `Bearer ${token(room, "spectator")}` } });
    assert.equal((await denied.json() as any).error.code, "FORBIDDEN");
  });
  it("completes a full Bo1 through the transport with exactly one finished game", async () => {
    const room = await create(); await command(room, "admin", { type: "START_MATCH" });
    for (let i = 0; i < 7; i++) {
      const state = await view(room); const game = state.match.games[0]!; const step = game.plan[game.turn!.stepIndex]!;
      const character = state.match.catalog.find(c => c.side === step.characterSide && !game.records.some(r => r.characterId === c.id))!;
      const role = step.team === "A" ? "teamA" : "teamB";
      await command(room, role, { type: "SELECT_CHARACTER", characterId: character.id }); await command(room, role, { type: "CONFIRM_SELECTION" });
    }
    const done = await view(room, "spectator"); assert.equal(done.match.status, "finished"); assert.equal(done.match.games.length, 1); assert.equal(done.match.rules.globalBan.enabled, false);
  });
});

describe('Tournament transport and persistence', () => {
  it('broadcasts an atomic group, retains spawn and score after restart, and prepares next game without starting', async () => {
    const preset=loadPreset('bo3');preset.rules.steps=preset.rules.steps.filter(s=>s.action==='pick');preset.rules.banCounts={survivor:0,hunter:0};preset.rules.timer.enabled=false;
    const room=await create({config:preset.config,rules:preset.rules});
    const audience=await socket(room,'spectator');
    try {
      await command(room,'admin',{type:'START_MATCH'});
      await command(room,'teamA',{type:'SELECT_CHARACTERS',characterIds:['survivor-01','survivor-02','survivor-03','survivor-04']});
      assert.equal((await view(room,'spectator')).match.games[0]!.turn!.selection,null);
      await command(room,'teamA',{type:'CONFIRM_SELECTION'});
      await audience.until(e=>e.type==='state'&&e.state.match.games[0]!.records.length===4);
      await command(room,'teamB',{type:'SELECT_CHARACTER',characterId:'hunter-01'});await command(room,'teamB',{type:'CONFIRM_SELECTION'});
      const denied=await post(room,'admin',await envelope(room,{type:'NEXT_GAME'}));assert.equal(denied.body.error.code,'SCORE_REQUIRED');
      await command(room,'admin',{type:'SET_SPAWN_MAP',gameNumber:1,mapId:'eversleeping-town',reason:'Map'});
      const picks=(await view(room)).match.games[0]!.records;
      for(const teamId of ['A','B'] as const) await command(room,teamId==='A'?'teamA':'teamB',{type:'ASSIGN_PLAYERS',gameNumber:1,teamId,names:Object.fromEntries(picks.filter(r=>r.team===teamId).map((r,i)=>[r.characterId!,teamId+'-'+i]))});
      for(const [i,r] of picks.entries())await command(room,r.team==='A'?'teamA':'teamB',{type:'PLACE_SPAWN',gameNumber:1,characterId:r.characterId!,position:regionPosition(regionMapFor('eversleeping-town')!,regionMapFor('eversleeping-town')!.regions[i===4?9:i]!)});
      await command(room,'teamA',{type:'LOCK_SPAWNS',gameNumber:1,teamId:'A'});await command(room,'teamB',{type:'LOCK_SPAWNS',gameNumber:1,teamId:'B'});
      await command(room,'admin',{type:'RECORD_SCORE',gameNumber:1,scores:{A:3,B:1},reason:'Official game result'});
    } finally { audience.ws.close(); }
    await mf.dispose();mf=runtime();
    const resumed=await view(room,'spectator');assert.equal(resumed.match.games[0]!.spawn!.positions['hunter-01']!.zoneId,'eversleeping-town-10');assert.equal(resumed.match.games[0]!.players!.names['hunter-01'],'B-0');assert.equal(resumed.match.games[0]!.score!.A,3);assert.equal(resumed.match.games[0]!.spawn!.lockedTeams.length,2);
    await command(room,'admin',{type:'NEXT_GAME'});const prepared=await view(room);assert.equal(prepared.match.games[1]!.phase,'waiting');assert.equal(prepared.match.games[1]!.turn,null);
    await command(room,'admin',{type:'START_GAME'});assert.equal((await view(room)).match.games[1]!.phase,'pick');
  });
  it('requires scoring a finished draft before replacing the match',async()=>{
    const preset=loadPreset('bo1');preset.config.spawnSelection=false;preset.rules.steps=preset.rules.steps.filter(s=>s.action==='pick');preset.rules.banCounts={survivor:0,hunter:0};
    const room=await create({config:preset.config,rules:preset.rules});await command(room,'admin',{type:'START_MATCH'});
    await command(room,'admin',{type:'ADMIN_LOCK_BATCH',characterIds:['survivor-01','survivor-02','survivor-03','survivor-04'],reason:'Lineup'});await command(room,'admin',{type:'ADMIN_LOCK',characterId:'hunter-01',reason:'Hunter'});
    let state=await view(room);const make=():ClientMessage=>({type:'new_match',requestId:crypto.randomUUID(),matchId:state.match.id,expectedRevision:state.match.revision,setup:{preset:'bo1'},reason:'Next match'});
    assert.equal((await post(room,'admin',make())).body.error.code,'SCORE_REQUIRED');
    for(const teamId of ['A','B'] as const) await command(room,teamId==='A'?'teamA':'teamB',{type:'ASSIGN_PLAYERS',gameNumber:1,teamId,names:Object.fromEntries(state.match.games[0]!.records.filter(r=>r.team===teamId).map((r,i)=>[r.characterId!,teamId+'-'+i]))});
    await command(room,'admin',{type:'RECORD_SCORE',gameNumber:1,scores:{A:2,B:2},reason:'Draw'});state=await view(room);assert.equal((await post(room,'admin',make())).body.type,'ack');
  });
});


describe('Registered roster transport', () => {
  it('rejects a coach, broadcasts a reserve assignment and persists member roles/photos after restart', async () => {
    const preset=loadPreset('bo1');preset.rules.steps=preset.rules.steps.filter(s=>s.action==='pick');preset.rules.banCounts={survivor:0,hunter:0};preset.rules.timer.enabled=false;
    for(const id of ['A','B'] as const) preset.config.teams[id].roster=withMembers(defaultBroadcast().teams[id],editorMembers(defaultBroadcast().teams[id]).map((m,i)=>({...m,name:id+(i+1),photoPath:'/images/player-'+(i+1)+'.png'})));
    const room=await create({config:preset.config,rules:preset.rules});await command(room,'admin',{type:'START_MATCH'});
    await command(room,'admin',{type:'ADMIN_LOCK_BATCH',characterIds:['survivor-01','survivor-02','survivor-03','survivor-04'],reason:'Referee locked survivor group'});
    await command(room,'admin',{type:'ADMIN_LOCK',characterId:'hunter-01',reason:'Referee locked hunter'});
    const bad=await post(room,'teamB',await envelope(room,{type:'ASSIGN_PLAYERS',gameNumber:1,teamId:'B',names:{'hunter-01':'B8'}}));assert.equal(bad.body.error.code,'PLAYER_NOT_ELIGIBLE');
    const audience=await socket(room,'spectator');
    try {
      await command(room,'teamB',{type:'ASSIGN_PLAYERS',gameNumber:1,teamId:'B',names:{'hunter-01':'B7'}});
      await audience.until(e=>e.type==='state'&&e.state.match.games[0]?.players?.names['hunter-01']==='B7');
    } finally { audience.ws.close(); }
    await mf.dispose();mf=runtime();
    const game=(await view(room,'spectator')).match.games[0]!;
    assert.equal(game.players!.names['hunter-01'],'B7');assert.equal(game.players!.photos!['hunter-01'],'/images/player-7.png');
    assert.equal(game.broadcast!.teams.B.members!.find(m=>m.slot==='coach')!.name,'B8');
  });
});
