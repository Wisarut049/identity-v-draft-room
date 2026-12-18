import { z } from "zod";
import { commandSchema, configSchema, rulesSchema } from "../domain/schema.ts";
import type { AccessRole, RoomView, ValidationIssue } from "../domain/types.ts";

export const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
export const setupSchema = z.union([
  z.strictObject({ preset: z.enum(["bo1", "bo3"]) }),
  z.strictObject({ config: configSchema, rules: rulesSchema }),
]);
export const messageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("sync") }),
  z.strictObject({ type: z.literal("command"), requestId: idSchema, matchId: idSchema, command: commandSchema }),
  z.strictObject({ type: z.literal("new_match"), requestId: idSchema, matchId: idSchema,
    expectedRevision: z.int().min(0), setup: setupSchema, reason: z.string().trim().min(1).max(500) }),
]);
export type Setup = z.infer<typeof setupSchema>;
export type ClientMessage = z.infer<typeof messageSchema>;
export interface ApiError { code: string; message: string; issues: ValidationIssue[] }
export interface RoomState { type: "state"; state: RoomView; role: AccessRole }
export type ServerMessage = RoomState
  | { type: "ack"; requestId: string; appliedRevision: number; matchId: string; replayed: boolean }
  | { type: "error"; requestId?: string; error: ApiError };
export interface CreatedRoom { roomId: string; links: Record<AccessRole, string> }
