import type { Game, MatchConfig, ResolvedStep, Rules, SideAssignment, TeamId, TeamSelector } from "./types.ts";
import { requireThat } from "./errors.ts";

export function otherTeam(team: TeamId): TeamId { return team === "A" ? "B" : "A"; }

export function sidesForGame(config: MatchConfig, gameIndex: number): SideAssignment {
  requireThat(Number.isInteger(gameIndex) && gameIndex >= 0 && gameIndex < config.gameCount, "INVALID_GAME", "Game index out of range");
  const survivor = config.sides.mode === "alternate"
    ? (gameIndex % 2 === 0 ? config.sides.firstSurvivorTeam : otherTeam(config.sides.firstSurvivorTeam))
    : config.sides.survivorTeams[gameIndex];
  requireThat(survivor, "MISSING_SIDES", `No side assignment for game ${gameIndex + 1}`);
  return { survivor, hunter: otherTeam(survivor) };
}

export function resolveTeam(selector: TeamSelector, config: MatchConfig, sides: SideAssignment): TeamId {
  switch (selector) {
    case "A": case "B": return selector;
    case "starting": return config.startingTeam;
    case "other": return otherTeam(config.startingTeam);
    case "survivor": return sides.survivor;
    case "hunter": return sides.hunter;
  }
}

export function resolveSteps(rules: Rules, config: MatchConfig, sides: SideAssignment): ResolvedStep[] {
  return rules.steps.map(step => ({ ...step, team: resolveTeam(step.team, config, sides) }));
}

/** Bo1 always disables carryover, even when an imported preset enables it. */
export function normalizeRules(rules: Rules, config: MatchConfig): Rules {
  const copy = structuredClone(rules);
  if (config.gameCount === 1) copy.globalBan.enabled = false;
  return copy;
}

/** Derived from current canonical games, so Undo/Reset cannot leave ghost bans. */
export function globalBannedIds(games: Game[], beforeIndex: number, rules: Rules): Set<string> {
  const ids = new Set<string>();
  if (!rules.globalBan.enabled) return ids;
  for (const game of games.slice(0, beforeIndex)) {
    if (game.phase !== "locked") continue;
    for (const record of game.records) {
      if (record.characterId && ((record.action === "pick" && rules.globalBan.carryPicks) || (record.action === "ban" && rules.globalBan.carryBans))) {
        ids.add(record.characterId);
      }
    }
  }
  return ids;
}

/** Resolve an optional per-game profile without mutating the match-wide rules. */
export function rulesForGame(rules: Rules, gameNumber: number): Rules {
  const profile = rules.gameProfiles?.[String(gameNumber)];
  return structuredClone(profile ? { ...rules, ...profile } : rules);
}
export function batchSteps(game: Game): ResolvedStep[] {
  if (!game.turn) return [];
  const first = game.plan[game.turn.stepIndex];
  if (!first) return [];
  const result: ResolvedStep[] = [];
  for (const step of game.plan.slice(game.turn.stepIndex)) {
    if (step.team !== first.team || step.action !== first.action || step.characterSide !== first.characterSide) break;
    result.push(step);
  }
  return result;
}
