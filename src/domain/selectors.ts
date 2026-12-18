import type { Actor, Character, Game, Match, PublicMatch, ResolvedStep, Room, RoomView, Side } from "./types.ts";
import { requireThat } from "./errors.ts";
import { globalBannedIds } from "./planning.ts";

export function currentGame(match: Match): Game {
  const game = match.games[match.currentGameIndex];
  requireThat(game, "INVALID_STATE", "Current game is missing");
  return game;
}

export function currentStep(match: Match): ResolvedStep | null {
  const game = currentGame(match);
  return game.turn ? game.plan[game.turn.stepIndex] ?? null : null;
}

export function phaseOf(match: Match): "waiting" | "ban" | "pick" | "locked" | "finished" {
  return match.status === "finished" ? "finished" : currentGame(match).phase;
}

export type CharacterStatus = "available" | "global_banned" | "banned" | "picked";
export function characterStatus(match: Match, id: string): CharacterStatus {
  const record = currentGame(match).records.find(record => record.characterId === id);
  if (record) return record.action === "ban" ? "banned" : "picked";
  return globalBannedIds(match.games, match.currentGameIndex, match.rules).has(id) ? "global_banned" : "available";
}

export function availableCharacters(match: Match, side: Side): Character[] {
  return match.catalog.filter(character => character.side === side && characterStatus(match, character.id) === "available");
}

export function remainingMs(match: Match, serverNow: number): number | null {
  const deadline = currentGame(match).turn?.deadlineAt;
  return deadline == null ? null : Math.max(0, deadline - serverNow);
}

/** Explicit allowlist: no room secrets, undo snapshots, or foreign provisional selections. */
export function publicMatch(match: Match, viewer: Actor): PublicMatch {
  const games = structuredClone(match.games);
  for (const game of games) {
    const selection = game.turn?.selection;
    if (selection && viewer.role !== "admin" && !(viewer.role === "team" && viewer.teamId === selection.team)) game.turn!.selection = null;
  }
  return {
    id: match.id, status: match.status, config: structuredClone(match.config), rules: structuredClone(match.rules),
    catalog: structuredClone(match.catalog), currentGameIndex: match.currentGameIndex, games,
    revision: match.revision, createdAt: match.createdAt, updatedAt: match.updatedAt,
    audit: match.audit.map(event => ({ id: event.id, revision: event.revision, at: event.at, kind: event.kind, gameNumber: event.gameNumber, data: structuredClone(event.data) })),
  };
}

export function roomView(room: Room, viewer: Actor, serverNow: number): RoomView {
  return { id: room.id, serverNow, match: publicMatch(room.match, viewer) };
}
