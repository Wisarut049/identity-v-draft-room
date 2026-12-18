import type { Character, Game, MatchConfig, Rules, Side, SideAssignment, ValidationIssue, ValidationResult } from "./types.ts";
import { configSchema, parse, parseCatalog, rulesSchema } from "./schema.ts";
import { DomainError } from "./errors.ts";
import { globalBannedIds, normalizeRules, resolveSteps, rulesForGame, sidesForGame } from "./planning.ts";

interface ValidationContext { gameIndex: number; games: Game[]; currentSides: SideAssignment }
const SIDES: Side[] = ["survivor", "hunter"];

/** Validate a complete draft, including the worst case of no skipped turns. */
export function validateDefinition(configInput: unknown, rulesInput: unknown, catalogInput: unknown, context?: ValidationContext): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const add = (code: string, path: string, message: string) => errors.push({ code, path, message });
  let config: MatchConfig, original: Rules, catalog: Character[];
  try {
    config = parse(configSchema, configInput);
    original = parse(rulesSchema, rulesInput);
    catalog = parseCatalog(catalogInput);
  } catch (error) {
    if (error instanceof DomainError) return { valid: false, errors: error.issues, warnings };
    throw error;
  }
  const rules = normalizeRules(original, config);
  if (original.globalBan.enabled && config.gameCount === 1) {
    warnings.push({ code: "GLOBAL_BAN_IGNORED", path: "globalBan", message: "Single-game matches always disable global bans." });
  }
  if (rules.timer.enabled && rules.timer.onTimeout === "skip") {
    warnings.push({ code: "SKIPPED_PICK", path: "timer.onTimeout", message: "Skipped picks remain empty; a completed draft may have an incomplete lineup." });
  }
  const formatCount = { Bo1: 1, Bo3: 3, Bo5: 5 };
  if (config.format !== "Custom" && config.gameCount !== formatCount[config.format]) {
    add("FORMAT_COUNT", "gameCount", `${config.format} requires ${formatCount[config.format]} games.`);
  }
  if (config.sides.mode === "manual" && config.sides.survivorTeams.length !== config.gameCount) {
    add("SIDE_SCHEDULE", "sides.survivorTeams", "Assign a survivor team for every game, with no extra entries.");
  }
  const ids = new Set<string>();
  catalog.forEach((character, index) => {
    if (ids.has(character.id)) add("DUPLICATE_CHARACTER_ID", `catalog.${index}.id`, `Duplicate id: ${character.id}`);
    ids.add(character.id);
  });
  const profiles = [{ key: "base", value: rules }, ...Object.entries(rules.gameProfiles ?? {}).map(([key, value]) => ({ key, value }))];
  for (const { key, value } of profiles) {
    if (key !== "base" && Number(key) > config.gameCount) add("PROFILE_GAME", `gameProfiles.${key}`, "Game profile exceeds the match game count.");
    const stepIds = new Set<string>();
    value.steps.forEach((step, index) => {
      if (stepIds.has(step.id)) add("DUPLICATE_STEP_ID", `${key}.steps.${index}.id`, `Duplicate step id: ${step.id}`);
      stepIds.add(step.id);
    });
    for (const side of SIDES) {
      const picks = value.steps.filter(step => step.characterSide === side && step.action === "pick").length;
      const bans = value.steps.filter(step => step.characterSide === side && step.action === "ban").length;
      if (picks !== (side === "survivor" ? 4 : 1)) add("PICK_COUNT", `${key}.steps`, `Require exactly ${side === "survivor" ? 4 : 1} ${side} pick steps.`);
      if (bans !== value.banCounts[side]) add("BAN_COUNT", `${key}.banCounts`, `${side}: steps contain ${bans} bans but the configured count is ${value.banCounts[side]}.`);
    }
  }
  if (errors.length) return { valid: false, errors, warnings };

  const firstIndex = context?.gameIndex ?? 0;
  const historicalGlobal = globalBannedIds(context?.games ?? [], firstIndex, rules);
  const reserved: Record<Side, number> = {
    survivor: catalog.filter(c => c.side === "survivor" && historicalGlobal.has(c.id)).length,
    hunter: catalog.filter(c => c.side === "hunter" && historicalGlobal.has(c.id)).length,
  };
  for (let index = firstIndex; index < config.gameCount; index++) {
    const sides = index === firstIndex && context ? context.currentSides : sidesForGame(config, index);
    const plan = resolveSteps(rulesForGame(rules, index + 1), config, sides);
    for (const step of plan) {
      if (step.action === "pick" && step.team !== sides[step.characterSide]) {
        add("PICK_OWNERSHIP", `games.${index + 1}.${step.id}`, `Team ${step.team} cannot pick ${step.characterSide} while playing the other side.`);
      }
    }
    const completed = index === firstIndex ? context?.games[index]?.records ?? [] : [];
    for (const record of completed) {
      const step = plan[record.stepIndex];
      if (!step || step.id !== record.stepId || step.action !== record.action || step.team !== record.team || step.characterSide !== record.characterSide) {
        add("COMPLETED_PREFIX", `steps.${record.stepIndex}`, "Cannot change an executed step. Undo or reset it first.");
      }
      if (record.characterId && historicalGlobal.has(record.characterId)) {
        add("GLOBAL_CONFLICT", `steps.${record.stepIndex}`, "New global-ban rules conflict with an already locked character.");
      }
    }
    for (const side of SIDES) {
      const skipped = completed.filter(r => r.characterSide === side && r.outcome === "skipped");
      const required = plan.filter(step => step.characterSide === side).length - skipped.length;
      const available = catalog.filter(character => character.side === side).length - reserved[side];
      if (available < required) add("POOL_EXHAUSTED", `games.${index + 1}.${side}`, `Game ${index + 1}: need ${required} ${side} characters but only ${Math.max(0, available)} remain.`);
      if (rules.globalBan.enabled) {
        const carries = (action: "ban" | "pick") => action === "pick" ? rules.globalBan.carryPicks : rules.globalBan.carryBans;
        reserved[side] += plan.filter(s => s.characterSide === side && carries(s.action)).length - skipped.filter(r => carries(r.action)).length;
      }
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function assertValid(result: ValidationResult): void {
  if (!result.valid) throw new DomainError("INVALID_RULES", "Match definition is invalid", result.errors);
}
