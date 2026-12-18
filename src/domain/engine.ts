import type { Actor, Command, EngineContext, Game, JsonValue, Match, MatchConfig, MatchSnapshot, Rules, SideAssignment } from "./types.ts";
import { DomainError, requireThat } from "./errors.ts";
import { commandSchema, configSchema, parse, parseCatalog, rulesSchema } from "./schema.ts";
import { normalizeRules, otherTeam, resolveSteps, rulesForGame, batchSteps, sidesForGame } from "./planning.ts";
import { assertValid, validateDefinition } from "./validation.ts";
import { availableCharacters, characterStatus, currentGame, currentStep } from "./selectors.ts";

import { applyTournamentCommand, blankSpawn } from "./tournament.ts";
import { defaultBroadcast } from "./broadcast.ts";

function blankGame(config: MatchConfig, rules: Rules, index: number, sides = sidesForGame(config, index)): Game {
  rules = rulesForGame(rules, index + 1);
  const broadcast = defaultBroadcast();
  for (const id of ["A", "B"] as const) if (config.teams[id].roster) broadcast.teams[id] = structuredClone(config.teams[id].roster!);
  return {
    ...(config.teams.A.roster || config.teams.B.roster ? { broadcast } : {}), number: index + 1, phase: "waiting", sides: structuredClone(sides),
    plan: resolveSteps(rules, config, sides), rulesSnapshot: structuredClone(rules),
    records: [], turn: null, startedAt: null, completedAt: null,
  };
}

function timestamp(now: number, lowerBound = 0): void {
  requireThat(Number.isSafeInteger(now) && now >= lowerBound, "INVALID_TIME", "Server timestamp must be a monotonic safe integer");
}

export function createMatch(input: { id: string; config: unknown; rules: unknown; catalog: unknown }, now: number): Match {
  timestamp(now);
  requireThat(/^[a-zA-Z0-9_-]{1,80}$/.test(input.id), "INVALID_ID", "Invalid match id");
  const config = parse(configSchema, input.config);
  const original = parse(rulesSchema, input.rules);
  const catalog = parseCatalog(input.catalog);
  assertValid(validateDefinition(config, original, catalog));
  const rules = normalizeRules(original, config);
  return {
    id: input.id, config, rules, catalog, status: "waiting", currentGameIndex: 0,
    games: [blankGame(config, rules, 0)], revision: 0, createdAt: now, updatedAt: now,
    audit: [], undoStack: [],
  };
}

function snapshot(match: Match): MatchSnapshot {
  return structuredClone({
    status: match.status, config: match.config, rules: match.rules,
    currentGameIndex: match.currentGameIndex, games: match.games,
  });
}

function startTurn(match: Match, index: number, now: number): void {
  const game = currentGame(match);
  const step = game.plan[index];
  if (!step) {
    game.phase = "locked";
    game.turn = null;
    game.completedAt = now;
    game.players = { phase: "selecting", names: {}, lockedTeams: [] };
    if (match.config.spawnSelection) game.spawn = blankSpawn(game.broadcast?.mapId);
    if (game.number === match.config.gameCount) match.status = "finished";
    return;
  }
  game.phase = step.action;
  game.turn = {
    stepIndex: index, startedAt: now,
    deadlineAt: match.rules.timer.enabled ? now + match.rules.timer.seconds * 1000 : null,
    awaitingAdmin: false, selection: null,
  };
}

function startGame(match: Match, now: number): void {
  currentGame(match).startedAt = now;
  match.status = "in_progress";
  startTurn(match, 0, now);
}

function activeTurn(match: Match): NonNullable<Game["turn"]> {
  const game = currentGame(match);
  requireThat(match.status === "in_progress" && (game.phase === "ban" || game.phase === "pick") && game.turn, "NO_ACTIVE_TURN", "No active turn");
  return game.turn;
}

function requireTeamTurn(match: Match, actor: Actor, now: number): void {
  const turn = activeTurn(match);
  const step = currentStep(match)!;
  requireThat(actor.role === "team", "FORBIDDEN", "Only a team can select/confirm its character");
  requireThat(actor.teamId === step.team, "WRONG_TURN", "It is the other team's turn");
  requireThat(!turn.awaitingAdmin, "AWAITING_ADMIN", "Turn is waiting for Admin");
  requireThat(turn.deadlineAt === null || now < turn.deadlineAt, "TURN_EXPIRED", "The server deadline has passed");
}

function checkCharacter(match: Match, id: string): void {
  const step = currentStep(match);
  requireThat(step, "NO_ACTIVE_TURN", "No active turn");
  const character = match.catalog.find(character => character.id === id);
  requireThat(character, "UNKNOWN_CHARACTER", "Character does not exist");
  requireThat(character.side === step.characterSide, "WRONG_CHARACTER_SIDE", "Wrong character side for this step");
  requireThat(characterStatus(match, id) === "available", "CHARACTER_UNAVAILABLE", "Character is already picked, banned, or globally banned");
  if (step.action === "pick") requireThat(currentGame(match).sides[character.side] === step.team, "PICK_OWNERSHIP", "Team must pick its own side");
}

function commitTurn(match: Match, characterId: string | null, source: "team" | "admin" | "timeout", eventId: string, now: number): void {
  const turn = activeTurn(match);
  const step = currentStep(match)!;
  if (characterId !== null) checkCharacter(match, characterId);
  currentGame(match).records.push({
    eventId, stepId: step.id, stepIndex: turn.stepIndex, team: step.team,
    action: step.action, characterSide: step.characterSide, characterId,
    outcome: characterId === null ? "skipped" : "locked", source, at: now,
  });
  startTurn(match, turn.stepIndex + 1, now);
}

function validateChange(match: Match, rules: Rules, sides: SideAssignment, includeRecords = true): void {
  const games = structuredClone(match.games);
  if (!includeRecords) games[match.currentGameIndex]!.records = [];
  assertValid(validateDefinition(match.config, rules, match.catalog, { gameIndex: match.currentGameIndex, games, currentSides: sides }));
}

function requireUnfinished(match: Match): void {
  requireThat(match.status !== "finished", "MATCH_FINISHED", "Match has finished; Undo or Reset before editing it");
}

/**
 * Authoritative, immutable reducer. actor, context.now and context.randomIndex MUST
 * come from the trusted server adapter. Never accept them from a socket payload.
 * The adapter must serialize commands per room and persist before broadcasting.
 */
export function dispatch(match: Match, input: unknown, actor: Actor, context: EngineContext): Match {
  const command: Command = parse(commandSchema, input);
  timestamp(context.now, match.updatedAt);
  requireThat(command.expectedRevision === match.revision, "STALE_REVISION", "Refresh state before retrying this command");
  if (command.type === "TIMEOUT") requireThat(actor.role === "system", "FORBIDDEN", "Only the server scheduler may expire a turn");
  else if (command.type === "SELECT_CHARACTER" || command.type === "SELECT_CHARACTERS" || command.type === "CONFIRM_SELECTION") requireTeamTurn(match, actor, context.now);
  else if (command.type === "ASSIGN_PLAYERS" || command.type === "PLACE_SPAWN" || command.type === "LOCK_SPAWNS") requireThat(actor.role === "admin" || actor.role === "team", "FORBIDDEN", "Teams or Admin only");
  else requireThat(actor.role === "admin", "FORBIDDEN", "Admin access required");

  const next = structuredClone(match);
  const game = currentGame(next);
  const now = context.now;
  const eventId = `${match.id}:event:${match.audit.length + 1}`;
  let data: JsonValue = {};
  let kind: string = command.type;

  switch (command.type) {
    case "START_MATCH":
    case "START_GAME":
      requireThat(game.phase === "waiting", "INVALID_TRANSITION", "Only a waiting game can start");
      validateChange(next, next.rules, game.sides);
      startGame(next, now);
      data = { rules: next.rules as unknown as JsonValue, config: next.config as unknown as JsonValue };
      break;
    case "SELECT_CHARACTER":
    case "SELECT_CHARACTERS": {
      const ids = command.type === "SELECT_CHARACTER" ? [command.characterId] : command.characterIds;
      requireThat(ids.length <= batchSteps(game).length && new Set(ids).size === ids.length, "INVALID_BATCH", "Choose distinct characters within consecutive matching steps");
      for (const id of ids) checkCharacter(next, id);
      activeTurn(next).selection = ids.length ? { team: currentStep(next)!.team, characterId: ids[0]!, characterIds: ids } : null;
      next.revision++;
      next.updatedAt = now;
      return next;
    }
    case "CONFIRM_SELECTION": {
      const selection = activeTurn(next).selection;
      requireThat(selection && selection.team === currentStep(next)!.team, "NO_SELECTION", "Select a character before confirming");
      const ids = selection.characterIds ?? [selection.characterId];
      requireThat(ids.length <= batchSteps(game).length && new Set(ids).size === ids.length, "INVALID_BATCH", "Invalid selection group");
      data = { characterId: ids[0]!, characterIds: ids, stepId: currentStep(next)!.id };
      for (const id of ids) commitTurn(next, id, "team", eventId, now);
      break;
    }
    case "ADMIN_LOCK_BATCH": {
      requireThat(command.characterIds.length <= batchSteps(game).length && new Set(command.characterIds).size === command.characterIds.length, "INVALID_BATCH", "Choose distinct characters within consecutive matching steps");
      data = { characterIds: command.characterIds, reason: command.reason };
      for (const id of command.characterIds) commitTurn(next, id, "admin", eventId, now);
      break;
    }
    case "ASSIGN_PLAYERS": case "REOPEN_PLAYERS": case "SET_SCENE": case "SET_SPAWN_MAP": case "PLACE_SPAWN": case "LOCK_SPAWNS": case "SKIP_SPAWN": case "RECORD_SCORE":
      data = applyTournamentCommand(game, command, actor, now);
      break;
    case "NEXT_GAME": {
      requireUnfinished(next);
      requireThat(next.status === "in_progress" && game.phase === "locked", "INVALID_TRANSITION", "Finish the current game first");
      requireThat(game.score, "SCORE_REQUIRED", "Record the current game score before preparing the next game");
      next.currentGameIndex++;
      requireThat(next.currentGameIndex < next.config.gameCount, "INVALID_TRANSITION", "No next game");
      next.games.push(blankGame(next.config, next.rules, next.currentGameIndex));
      if (game.broadcast) currentGame(next).broadcast = { ...structuredClone(game.broadcast), scene: "auto" };
      validateChange(next, next.rules, currentGame(next).sides);
      // Preparing the next game must never start its turn clock. Admin starts explicitly.
      data = { fromGame: game.number, toGame: currentGame(next).number };
      break;
    }
    case "TIMEOUT": {
      const turn = activeTurn(next);
      requireThat(next.rules.timer.enabled && turn.deadlineAt !== null, "TIMER_DISABLED", "This turn has no deadline");
      requireThat(!turn.awaitingAdmin, "AWAITING_ADMIN", "Timeout already handled");
      requireThat(now >= turn.deadlineAt, "NOT_EXPIRED", "The server deadline has not passed");
      const stepId = currentStep(next)!.id;
      switch (next.rules.timer.onTimeout) {
        case "wait_admin":
          turn.awaitingAdmin = true;
          turn.selection = null;
          data = { stepId, outcome: "waiting_for_admin" };
          break;
        case "skip":
          commitTurn(next, null, "timeout", eventId, now);
          data = { stepId, outcome: "skipped" };
          break;
        case "random": {
          const candidates = availableCharacters(next, currentStep(next)!.characterSide);
          if (!candidates.length) {
            turn.awaitingAdmin = true;
            turn.selection = null;
            kind = "TIMEOUT_POOL_EMPTY";
            data = { stepId, outcome: "waiting_for_admin" };
            break;
          }
          requireThat(context.randomIndex, "RNG_REQUIRED", "Server must supply a secure random index generator");
          const index = context.randomIndex(candidates.length);
          requireThat(Number.isInteger(index) && index >= 0 && index < candidates.length, "INVALID_RNG", "Random index out of range");
          const id = candidates[index]!.id;
          commitTurn(next, id, "timeout", eventId, now);
          data = { stepId, outcome: "random", characterId: id };
          break;
        }
      }
      break;
    }
    case "SKIP_TURN":
      data = { reason: command.reason, stepId: currentStep(next)?.id ?? null };
      commitTurn(next, null, "admin", eventId, now);
      break;
    case "ADMIN_LOCK":
      data = { reason: command.reason, characterId: command.characterId, stepId: currentStep(next)?.id ?? null };
      commitTurn(next, command.characterId, "admin", eventId, now);
      break;
    case "ADD_TIME": {
      const turn = activeTurn(next);
      requireThat(next.rules.timer.enabled && turn.deadlineAt !== null, "TIMER_DISABLED", "Enable the timer in Rules first");
      const previous = turn.deadlineAt;
      turn.deadlineAt = Math.max(now, previous) + command.seconds * 1000;
      turn.awaitingAdmin = false;
      data = { reason: command.reason, previousDeadline: previous, deadline: turn.deadlineAt };
      break;
    }
    case "EDIT_RULES": {
      requireUnfinished(next);
      const rules = normalizeRules(command.rules, next.config);
      // Between games the new definition applies only to future games.
      if (game.phase === "locked") {
        const index = next.currentGameIndex + 1;
        assertValid(validateDefinition(next.config, rules, next.catalog, { gameIndex: index, games: next.games, currentSides: sidesForGame(next.config, index) }));
      } else validateChange(next, rules, game.sides);
      data = { reason: command.reason, before: next.rules as unknown as JsonValue, after: rules as unknown as JsonValue };
      const timerChanged = JSON.stringify(next.rules.timer) !== JSON.stringify(rules.timer);
      next.rules = rules;
      if (game.phase !== "locked") {
        game.rulesSnapshot = rulesForGame(rules, game.number);
        game.plan = resolveSteps(game.rulesSnapshot, next.config, game.sides);
        if (game.turn) {
          if (timerChanged || !game.plan[game.turn.stepIndex]) startTurn(next, game.turn.stepIndex, now);
          else {
            game.turn.selection = null;
            game.phase = game.plan[game.turn.stepIndex]!.action;
          }
        }
      }
      break;
    }
    case "SET_SIDES": {
      requireUnfinished(next);
      requireThat(game.phase !== "locked" && game.records.length === 0, "SIDES_LOCKED", "Change sides before any committed action; otherwise reset the game first");
      const sides = { survivor: command.survivorTeam, hunter: otherTeam(command.survivorTeam) };
      validateChange(next, next.rules, sides);
      data = { reason: command.reason, before: { ...game.sides }, after: { ...sides } };
      game.sides = sides;
      game.plan = resolveSteps(rulesForGame(next.rules, game.number), next.config, sides);
      if (game.turn) startTurn(next, game.turn.stepIndex, now);
      break;
    }
    case "SET_BROADCAST": {
      requireThat(command.gameNumber === game.number, "GAME_CHANGED", "The game changed; reopen broadcast settings");
      requireThat(Object.keys(command.broadcast.characterArt).every(id => next.catalog.some(c => c.id === id)), "UNKNOWN_CHARACTER", "Artwork must reference a catalog character");
      data = { reason: command.reason, before: (game.broadcast ?? null) as unknown as JsonValue, after: command.broadcast as unknown as JsonValue };
      requireThat(!game.spawn || command.broadcast.mapId === game.broadcast?.mapId, "SPAWN_MAP_LOCKED", "Change the spawn map using the spawn panel so all positions reset together");
      game.broadcast = structuredClone(command.broadcast);
      break;
    }
    case "RESET_GAME": {
      const wasWaiting = game.phase === "waiting";
      validateChange(next, next.rules, game.sides, false);
      next.games[next.currentGameIndex] = blankGame(next.config, next.rules, next.currentGameIndex, game.sides);
      if (game.broadcast) currentGame(next).broadcast = structuredClone(game.broadcast);
      if (!wasWaiting) startGame(next, now);
      data = { reason: command.reason, removedRecords: game.records as unknown as JsonValue };
      break;
    }
    case "UNDO": {
      const undo = next.undoStack.pop();
      requireThat(undo, "NOTHING_TO_UNDO", "There is no committed action to undo");
      Object.assign(next, structuredClone(undo.snapshot));
      const restored = currentGame(next);
      // Never restore an old expired clock or resurrect a provisional selection.
      if (restored.turn) startTurn(next, restored.turn.stepIndex, now);
      data = { reason: command.reason, undoneEventId: undo.eventId };
      break;
    }
    default: {
      const unreachable: never = command;
      throw new DomainError("UNKNOWN_COMMAND", String(unreachable));
    }
  }
  next.revision++;
  next.updatedAt = now;
  if (command.type !== "UNDO") {
    const previous = snapshot(match);
    for (const previousGame of previous.games) if (previousGame.turn) previousGame.turn.selection = null;
    next.undoStack.push({ eventId, snapshot: previous });
  }
  next.audit.push({ id: eventId, revision: next.revision, at: now, actor: structuredClone(actor), kind, gameNumber: currentGame(next).number, data });
  return next;
}
