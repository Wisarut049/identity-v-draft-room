import { createMatch, dispatch, loadPreset, sampleCatalog, currentGame, currentStep, availableCharacters, phaseOf } from "../src/domain/index.ts";
import type { Actor, CommandPayload } from "../src/domain/index.ts";

// Local deterministic demonstration, NOT an HTTP/socket server.
const admin: Actor = { role: "admin", subject: "demo-referee" };
let now = Date.now();
let match = createMatch({ id: "demo-bo1", ...loadPreset("bo1"), catalog: sampleCatalog }, now);

function apply(payload: CommandPayload, actor: Actor): void {
  match = dispatch(match, { ...payload, expectedRevision: match.revision }, actor, { now: ++now });
}

console.log("State:", phaseOf(match));
apply({ type: "START_MATCH" }, admin);
while (currentStep(match)) {
  const step = currentStep(match)!;
  const actor: Actor = { role: "team", teamId: step.team, subject: `demo-team-${step.team}` };
  const character = availableCharacters(match, step.characterSide)[0]!;
  apply({ type: "SELECT_CHARACTER", characterId: character.id }, actor);
  apply({ type: "CONFIRM_SELECTION" }, actor);
  console.log(`Team ${step.team} | ${step.action.padEnd(4)} | ${character.name.en} | next: ${phaseOf(match)}`);
}
console.log(JSON.stringify({ status: match.status, games: match.games.length, globalBan: match.rules.globalBan.enabled, lockedCharacters: currentGame(match).records.length, auditEvents: match.audit.length }, null, 2));
