import { DurableObject } from "cloudflare:workers";
import { createMatch, dispatch } from "../src/domain/engine.ts";
import { currentGame, publicMatch, roomView } from "../src/domain/selectors.ts";
import { loadPreset, sampleCatalog } from "../src/domain/presets.ts";
import { parse } from "../src/domain/schema.ts";
import { DomainError, requireThat } from "../src/domain/errors.ts";
import { validateDefinition } from "../src/domain/validation.ts";
import type { AccessRole, Match, Room, UndoEntry } from "../src/domain/types.ts";
import { messageSchema, setupSchema } from "../src/shared/protocol.ts";
import type { ClientMessage, ServerMessage, Setup } from "../src/shared/protocol.ts";
import { actorFor, apiError, authenticate, hash, json, readJson, ROLES, roleToken, secret } from "./security.ts";
import type { Session } from "./security.ts";

export interface Env {
  ROOMS: DurableObjectNamespace<DraftRoom>;
  ASSETS: Fetcher;
  CREATE_LIMITER?: RateLimit;
}

function definition(setup: Setup) { return "preset" in setup ? loadPreset(setup.preset) : setup; }
function matchFrom(setup: Setup, now: number): Match {
  return createMatch({ id: crypto.randomUUID(), ...definition(setup), catalog: sampleCatalog }, now);
}
function randomIndex(max: number): number {
  const ceiling = Math.floor(0x1_0000_0000 / max) * max;
  let value: number;
  do { value = crypto.getRandomValues(new Uint32Array(1))[0]!; } while (value >= ceiling);
  return value % max;
}

export class DraftRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS data (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS undo (seq INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, value TEXT NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS receipts (key TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, value TEXT NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS archives (id TEXT PRIMARY KEY, value TEXT NOT NULL)`);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window INTEGER NOT NULL)`);
  }

  private room(): Room {
    const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM data WHERE key = 'room'").toArray()[0];
    requireThat(row, "NOT_FOUND", "Room does not exist");
    return JSON.parse(row.value) as Room;
  }
  private write(room: Room): void {
    room.match.undoStack = [];
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO data (key, value) VALUES ('room', ?)", JSON.stringify(room));
  }
  private rate(key: string, max = 120): void {
    const window = Math.floor(Date.now() / 60_000);
    const row = this.ctx.storage.sql.exec<{ count: number; window: number }>("SELECT count, window FROM limits WHERE key = ?", key).toArray()[0];
    const count = row?.window === window ? row.count + 1 : 1;
    requireThat(count <= max, "RATE_LIMITED", "Too many requests; try again shortly");
    this.ctx.storage.sql.exec("INSERT OR REPLACE INTO limits VALUES (?, ?, ?)", key, count, window);
  }
  private view(room: Room, session: Session): ServerMessage {
    return { type: "state", role: session.role, state: roomView(room, actorFor(session), Date.now()) };
  }
  private broadcast(room: Room): void {
    for (const socket of this.ctx.getWebSockets()) {
      const session = socket.deserializeAttachment() as Session;
      try { socket.send(JSON.stringify(this.view(room, session))); } catch { try { socket.close(1011, "Reconnect to sync"); } catch { /* Already closed. */ } }
    }
  }
  private async schedule(room: Room): Promise<void> {
    const turn = currentGame(room.match).turn;
    if (turn?.deadlineAt && !turn.awaitingAdmin && room.match.status === "in_progress") await this.ctx.storage.setAlarm(turn.deadlineAt);
    else await this.ctx.storage.deleteAlarm();
  }
  private checkpoint(next: Match, commandType: string): void {
    if (commandType === "UNDO") {
      this.ctx.storage.sql.exec("DELETE FROM undo WHERE seq = (SELECT MAX(seq) FROM undo WHERE match_id = ?)", next.id);
    } else {
      const entry = next.undoStack.at(-1);
      if (entry) this.ctx.storage.sql.exec("INSERT INTO undo (match_id, value) VALUES (?, ?)", next.id, JSON.stringify(entry));
    }
  }
  private withUndo(room: Room, type: string): void {
    room.match.undoStack = [];
    if (type === "UNDO") {
      const row = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM undo WHERE match_id = ? ORDER BY seq DESC LIMIT 1", room.match.id).toArray()[0];
      if (row) room.match.undoStack = [JSON.parse(row.value) as UndoEntry];
    }
  }

  async fetch(request: Request): Promise<Response> {
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        const url = new URL(request.url);
        if (url.pathname === "/internal/init" && request.method === "POST") {
          const exists = this.ctx.storage.sql.exec("SELECT key FROM data WHERE key = 'room'").toArray().length;
          requireThat(!exists, "ALREADY_EXISTS", "Room already initialized");
          const { roomId, setup, origin } = await request.json() as { roomId: string; setup: Setup; origin: string };
          const room: Room = { id: roomId, createdAt: Date.now(), access: {} as Room["access"], match: matchFrom(parse(setupSchema, setup), Date.now()) };
          const links = {} as Record<AccessRole, string>;
          const adminToken = secret();
          for (const role of ROLES) {
            const token = await roleToken(adminToken, roomId, role);
            room.access[role] = { tokenHash: await hash(token), version: 1 };
            links[role] = `${origin}/room/${roomId}/${role}#token=${token}`;
          }
          this.write(room);
          return json({ roomId, links }, 201);
        }
        const room = this.room();
        this.rate("handshakes", 300);
        const protocols = request.headers.get("sec-websocket-protocol")?.split(",").map(s => s.trim()) ?? [];
        const token = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? protocols.find(p => p.startsWith("token."))?.slice(6) ?? "";
        const session = await authenticate(room, token);
        const archive = /\/archives(?:\/([a-f0-9-]{36}))?$/.exec(url.pathname);
        if (archive && request.method === "GET") {
          requireThat(session.role === "admin", "FORBIDDEN", "Admin access required");
          if (archive[1]) {
            const saved = this.ctx.storage.sql.exec<{ value: string }>("SELECT value FROM archives WHERE id = ?", archive[1]).toArray()[0];
            requireThat(saved, "NOT_FOUND", "Archived match not found");
            return json({ match: publicMatch(JSON.parse(saved.value) as Match, actorFor(session)) });
          }
          const matches = this.ctx.storage.sql.exec<{ id: string; updatedAt: number; teamA: string; teamB: string; format: string }>("SELECT id, json_extract(value, '$.updatedAt') AS updatedAt, json_extract(value, '$.config.teams.A.name') AS teamA, json_extract(value, '$.config.teams.B.name') AS teamB, json_extract(value, '$.config.format') AS format FROM archives ORDER BY updatedAt DESC LIMIT 100").toArray();
          return json({ matches });
        }
        if (url.pathname.endsWith("/links")) {
          requireThat(session.role === "admin", "FORBIDDEN", "Admin access required");
          const links = {} as Record<AccessRole, string>;
          for (const role of ROLES) links[role] = `${url.origin}/room/${room.id}/${role}#token=${await roleToken(token, room.id, role)}`;
          return json({ roomId: room.id, links });
        }
        if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
          requireThat(protocols.includes("idv-draft-v1"), "INVALID_INPUT", "Unknown WebSocket protocol");
          requireThat(this.ctx.getWebSockets().length < 100, "ROOM_FULL", "Maximum 100 connections per room");
          const pair = new WebSocketPair();
          const client = pair[0], server = pair[1];
          this.ctx.acceptWebSocket(server);
          server.serializeAttachment(session);
          server.send(JSON.stringify(this.view(room, session)));
          return new Response(null, { status: 101, webSocket: client, headers: { "Sec-WebSocket-Protocol": "idv-draft-v1" } });
        }
        if (request.method === "GET") return json(this.view(room, session));
        if (request.method === "POST") {
          const message = parse(messageSchema, await readJson(request));
          const response = await this.handle(message, session);
          return json(response);
        }
        return json({ error: { code: "NOT_FOUND", message: "Not found", issues: [] } }, 404);
      } catch (error) {
        const detail = apiError(error);
        return json({ error: detail }, detail.code === "UNAUTHORIZED" ? 401 : detail.code === "NOT_FOUND" ? 404 : detail.code === "RATE_LIMITED" ? 429 : detail.code === "INTERNAL_ERROR" ? 500 : 400);
      }
    });
  }

  private async handle(message: ClientMessage, session: Session): Promise<ServerMessage> {
    const room = this.room();
    requireThat(room.access[session.role].version === session.version, "UNAUTHORIZED", "Access link is no longer valid");
    this.rate(session.role);
    if (message.type === "sync") return this.view(room, session);
    const key = `${session.role}:${session.version}:${message.requestId}`;
    const fingerprint = await hash(JSON.stringify(message));
    const receipt = this.ctx.storage.sql.exec<{ fingerprint: string; value: string }>("SELECT fingerprint, value FROM receipts WHERE key = ?", key).toArray()[0];
    if (receipt) {
      requireThat(receipt.fingerprint === fingerprint, "REQUEST_ID_REUSED", "Request ID was used for different content");
      return { ...JSON.parse(receipt.value), replayed: true } as ServerMessage;
    }
    requireThat(message.matchId === room.match.id, "MATCH_CHANGED", "A new match has started; sync before acting");
    const now = Math.max(Date.now(), room.match.updatedAt);
    const actor = actorFor(session);
    let next: Match;
    let old: Match | null = null;
    if (message.type === "new_match") {
      requireThat(session.role === "admin", "FORBIDDEN", "Admin access required");
      requireThat(message.expectedRevision === room.match.revision, "STALE_REVISION", "State changed; sync first");
      requireThat(currentGame(room.match).phase !== "locked" || currentGame(room.match).score, "SCORE_REQUIRED", "Record this game before creating the next match");
      next = matchFrom(message.setup, now);
      old = structuredClone(room.match);
      old.revision++;
      old.updatedAt = now;
      old.audit.push({ id: `${old.id}:event:${old.audit.length + 1}`, revision: old.revision, at: now, actor, kind: "MATCH_REPLACED", gameNumber: currentGame(old).number, data: { reason: message.reason, nextMatchId: next.id } });
    } else {
      this.withUndo(room, message.command.type);
      next = dispatch(room.match, message.command, actor, { now, randomIndex });
    }
    const ack: ServerMessage = { type: "ack", requestId: message.requestId, appliedRevision: next.revision, matchId: next.id, replayed: false };
    await this.ctx.storage.transaction(async () => {
      if (old) this.ctx.storage.sql.exec("INSERT INTO archives (id, value) VALUES (?, ?)", old.id, JSON.stringify(old));
      if (message.type === "command") this.checkpoint(next, message.command.type);
      room.match = next;
      this.write(room);
      this.ctx.storage.sql.exec("INSERT INTO receipts VALUES (?, ?, ?)", key, fingerprint, JSON.stringify(ack));
      await this.schedule(room);
    });
    this.broadcast(room);
    return ack;
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      let requestId: string | undefined;
      try {
        requireThat(typeof raw === "string" && new TextEncoder().encode(raw).length <= 131_072, "INVALID_INPUT", "Expected a JSON message up to 128 KiB");
        let input: unknown;
        try { input = JSON.parse(raw); } catch { throw new DomainError("INVALID_JSON", "Malformed JSON"); }
        if (input && typeof input === "object" && "requestId" in input && typeof input.requestId === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(input.requestId)) requestId = input.requestId;
        const message = parse(messageSchema, input);
        if (message.type !== "sync") requestId = message.requestId;
        const session = socket.deserializeAttachment() as Session;
        const response = await this.handle(message, session);
        socket.send(JSON.stringify(response));
        // A retried request may not broadcast; always sync the caller to the latest state.
        if (response.type === "ack" && response.replayed) socket.send(JSON.stringify(this.view(this.room(), session)));
      } catch (error) {
        socket.send(JSON.stringify({ type: "error", ...(requestId ? { requestId } : {}), error: apiError(error) }));
      }
    });
  }
  webSocketClose(socket: WebSocket, code: number): void { socket.close(code === 1006 ? 1000 : code, "Disconnected"); }
  async alarm(): Promise<void> {
    await this.ctx.blockConcurrencyWhile(async () => {
      const room = this.room();
      const turn = currentGame(room.match).turn;
      if (!turn?.deadlineAt || turn.awaitingAdmin || room.match.status !== "in_progress") return;
      const now = Math.max(Date.now(), room.match.updatedAt);
      if (now < turn.deadlineAt) { await this.schedule(room); return; }
      room.match.undoStack = [];
      const next = dispatch(room.match, { type: "TIMEOUT", expectedRevision: room.match.revision }, { role: "system", subject: "cloudflare-alarm" }, { now, randomIndex });
      await this.ctx.storage.transaction(async () => { this.checkpoint(next, "TIMEOUT"); room.match = next; this.write(room); await this.schedule(room); });
      this.broadcast(room);
    });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) return json({ error: { code: "ORIGIN_DENIED", message: "Cross-origin requests are not allowed", issues: [] } }, 403);
      if (url.pathname === "/api/health") return json({ ok: true, version: "1.0.0", runtime: "cloudflare-durable-objects" });
      if (url.pathname === "/api/catalog" && request.method === "GET") return json(sampleCatalog);
      if (url.pathname === "/api/presets" && request.method === "GET") return json([loadPreset("bo1"), loadPreset("bo3")]);
      if (url.pathname === "/api/validate" && request.method === "POST") {
        const setup = definition(parse(setupSchema, await readJson(request)));
        return json(validateDefinition(setup.config, setup.rules, sampleCatalog));
      }
      if (url.pathname === "/api/rooms" && request.method === "POST") {
        const limit = await env.CREATE_LIMITER?.limit({ key: request.headers.get("cf-connecting-ip") ?? "unknown" });
        requireThat(limit?.success !== false, "RATE_LIMITED", "Room creation limit reached; try again shortly");
        const setup = parse(setupSchema, await readJson(request));
        const roomId = crypto.randomUUID();
        return env.ROOMS.getByName(roomId).fetch(new Request("https://room/internal/init", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roomId, setup, origin: url.origin }) }));
      }
      const route = /^\/api\/rooms\/([a-f0-9-]{36})(?:\/(ws|command|links|archives)(?:\/[a-f0-9-]{36})?)?$/.exec(url.pathname);
      if (route) {
        if (route[2] === "ws" && request.headers.get("upgrade")?.toLowerCase() !== "websocket") return json({ error: { code: "UPGRADE_REQUIRED", message: "Use WebSocket", issues: [] } }, 426);
        return env.ROOMS.getByName(route[1]!).fetch(request);
      }
      if (url.pathname.startsWith("/api/")) return json({ error: { code: "NOT_FOUND", message: "Not found", issues: [] } }, 404);
      if (url.pathname.startsWith("/room/") || url.pathname.startsWith("/overlay/")) {
        const asset = new URL("/", url.origin);
        return env.ASSETS.fetch(new Request(asset, request));
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      const detail = apiError(error);
      return json({ error: detail }, detail.code === "INTERNAL_ERROR" ? 500 : detail.code === "RATE_LIMITED" ? 429 : 400);
    }
  },
} satisfies ExportedHandler<Env>;
