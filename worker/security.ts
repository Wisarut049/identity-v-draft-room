import { DomainError } from "../src/domain/errors.ts";
import type { AccessRole, Actor, Room } from "../src/domain/types.ts";
import type { ApiError } from "../src/shared/protocol.ts";

export const ROLES: AccessRole[] = ["admin", "teamA", "teamB", "spectator"];
export interface Session { role: AccessRole; version: number }
export function secret(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export async function hash(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
export async function roleToken(adminToken: string, roomId: string, role: AccessRole): Promise<string> {
  if (role === "admin") return adminToken;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(adminToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${roomId}:${role}`)));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export async function authenticate(room: Room, token: string): Promise<Session> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new DomainError("UNAUTHORIZED", "Invalid access link");
  const digest = await hash(token);
  for (const role of ROLES) {
    const stored = room.access[role].tokenHash;
    let diff = stored.length ^ digest.length;
    for (let i = 0; i < digest.length; i++) diff |= digest.charCodeAt(i) ^ (stored.charCodeAt(i) || 0);
    if (diff === 0) return { role, version: room.access[role].version };
  }
  throw new DomainError("UNAUTHORIZED", "Invalid access link");
}
export function actorFor(session: Session): Actor {
  const subject = `${session.role}:v${session.version}`;
  if (session.role === "admin") return { role: "admin", subject };
  if (session.role === "spectator") return { role: "spectator", subject };
  return { role: "team", teamId: session.role === "teamA" ? "A" : "B", subject };
}
export function apiError(error: unknown): ApiError {
  return error instanceof DomainError
    ? { code: error.code, message: error.message, issues: error.issues }
    : { code: "INTERNAL_ERROR", message: "The server could not complete the request", issues: [] };
}
export function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" } });
}
export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json")) throw new DomainError("INVALID_INPUT", "Expected application/json");
  const reader = request.body?.getReader();
  if (!reader) throw new DomainError("INVALID_INPUT", "Missing JSON body");
  let size = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 131_072) { await reader.cancel(); throw new DomainError("PAYLOAD_TOO_LARGE", "Maximum payload is 128 KiB"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new DomainError("INVALID_JSON", "Malformed JSON"); }
}
