import assert from "node:assert/strict";
import { createMatch, dispatch, DomainError, loadPreset, sampleCatalog, availableCharacters, currentStep } from "../src/domain/index.ts";
import type { Actor, CommandPayload, EngineContext, Match, Preset } from "../src/domain/index.ts";

export const admin: Actor = { role: "admin", subject: "admin-session" };
export const teamA: Actor = { role: "team", teamId: "A", subject: "team-a-session" };
export const teamB: Actor = { role: "team", teamId: "B", subject: "team-b-session" };
export const spectator: Actor = { role: "spectator", subject: "spectator-session" };
export const system: Actor = { role: "system", subject: "scheduler" };
export const NOW = 1_800_000_000_000;

export function fixture(name: "bo1" | "bo3" = "bo1", edit?: (preset: Preset) => void): Match {
  const preset = loadPreset(name);
  // Legacy reducer fixtures isolate the character draft; tournament tests opt into spawns.
  preset.config.spawnSelection = false;
  edit?.(preset);
  return createMatch({ id: "test-match", ...preset, catalog: sampleCatalog }, NOW);
}

export function send(match: Match, payload: CommandPayload, actor = admin, context: Partial<EngineContext> = {}): Match {
  return dispatch(match, { ...payload, expectedRevision: match.revision }, actor, { now: match.updatedAt + 1, ...context });
}

export function start(match = fixture()): Match { return send(match, { type: "START_MATCH" }); }
export function actorForTurn(match: Match): Actor { return currentStep(match)!.team === "A" ? teamA : teamB; }

export function lock(match: Match, id?: string): Match {
  const actor = actorForTurn(match);
  const characterId = id ?? availableCharacters(match, currentStep(match)!.characterSide)[0]!.id;
  const selected = send(match, { type: "SELECT_CHARACTER", characterId }, actor);
  return send(selected, { type: "CONFIRM_SELECTION" }, actor);
}

export function finishGame(match: Match): Match {
  let next = match;
  while (currentStep(next)) next = lock(next);
  return next;
}

export function expectCode(code: string, action: () => unknown): void {
  assert.throws(action, (error: unknown) => error instanceof DomainError && error.code === code);
}

export function withPlayers(match: Match): Match {
  let next = match;
  const game = match.games[match.currentGameIndex]!;
  for (const teamId of ["A", "B"] as const) if (!game.players?.lockedTeams.includes(teamId)) {
    const picks = game.records.filter(r => r.action === "pick" && r.team === teamId && r.characterId);
    next = send(next, { type: "ASSIGN_PLAYERS", gameNumber: game.number, teamId, names: Object.fromEntries(picks.map((r,i) => [r.characterId!, `${teamId}-Player-${i + 1}`])) }, teamId === "A" ? teamA : teamB);
  }
  return next;
}

export function withScore(match: Match): Match {
  if (match.games[match.currentGameIndex]!.players?.phase === "selecting") match = withPlayers(match);
  return send(match, { type: "RECORD_SCORE", gameNumber: match.currentGameIndex + 1, scores: { A: 3, B: 1 }, reason: "Test result" });
}
export function nextGame(match: Match): Match {
  return send(send(match.games[match.currentGameIndex]!.score ? match : withScore(match), { type: "NEXT_GAME" }), { type: "START_GAME" });
}
