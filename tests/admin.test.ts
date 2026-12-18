import { nextGame, withScore } from "./helpers.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentGame, currentStep, characterStatus } from "../src/domain/index.ts";
import { expectCode, finishGame, fixture, lock, send, start, teamA } from "./helpers.ts";

describe("Admin controls and append-only audit", () => {
  it("Undo restores a ban, clears private selection, renews the clock, preserves audit", () => {
    const locked = lock(start(), "survivor-01");
    const previousLog = structuredClone(locked.audit);
    const undone = send(locked, { type: "UNDO", reason: "Misclick" });
    assert.equal(currentGame(undone).records.length, 0);
    assert.equal(characterStatus(undone, "survivor-01"), "available");
    assert.equal(currentStep(undone)?.id, "ban-survivor-1");
    assert.equal(currentGame(undone).turn!.selection, null);
    assert.equal(currentGame(undone).turn!.deadlineAt, undone.updatedAt + 45_000);
    assert.equal(undone.revision, locked.revision + 1);
    assert.deepEqual(undone.audit.slice(0, previousLog.length), previousLog);
    assert.equal(undone.audit.at(-1)!.kind, "UNDO");
  });

  it("Undo final pick reopens a finished Bo1", () => {
    const undone = send(finishGame(start()), { type: "UNDO", reason: "Wrong hunter" });
    assert.equal(undone.status, "in_progress");
    assert.equal(currentStep(undone)?.id, "pick-hunter-1");
    assert.equal(lock(undone).status, "finished");
  });

  it("Undo next-game transition removes the new game without losing history", () => {
    const firstDone = withScore(finishGame(start(fixture("bo3"))));
    const next = send(firstDone, { type: "NEXT_GAME" });
    const undone = send(next, { type: "UNDO", reason: "Review game one" });
    assert.equal(undone.games.length, 1);
    assert.equal(undone.currentGameIndex, 0);
    assert.equal(currentGame(undone).phase, "locked");
    assert.equal(send(undone, { type: "NEXT_GAME" }).games.length, 2);
  });

  it("Undo start returns waiting and rejects another undo", () => {
    const undone = send(start(), { type: "UNDO", reason: "Not ready" });
    assert.equal(undone.status, "waiting");
    assert.equal(currentGame(undone).turn, null);
    expectCode("NOTHING_TO_UNDO", () => send(undone, { type: "UNDO", reason: "Again" }));
  });

  it("Reset finished Bo1 restarts game one and preserves the entire audit", () => {
    const done = finishGame(start());
    const reset = send(done, { type: "RESET_GAME", reason: "Redraft" });
    assert.equal(reset.status, "in_progress");
    assert.equal(reset.games.length, 1);
    assert.equal(currentGame(reset).records.length, 0);
    assert.equal(reset.audit.length, done.audit.length + 1);
    assert.equal(finishGame(reset).status, "finished");
  });

  it("Reset game two clears only that game and keeps game-one global bans", () => {
    const first = withScore(finishGame(start(fixture("bo3"))));
    const second = lock(nextGame(first));
    const reset = send(second, { type: "RESET_GAME", reason: "Connection problem" });
    assert.deepEqual(reset.games[0], first.games[0]);
    assert.equal(currentGame(reset).records.length, 0);
    assert.equal(characterStatus(reset, "survivor-02"), "global_banned");
    assert.equal(characterStatus(reset, "survivor-01"), "available");
  });

  it("Admin can skip and add time with audit reasons", () => {
    const match = start();
    const extended = send(match, { type: "ADD_TIME", seconds: 10, reason: "Network interruption" });
    assert.equal(currentGame(extended).turn!.deadlineAt, currentGame(match).turn!.deadlineAt! + 10_000);
    const skipped = send(extended, { type: "SKIP_TURN", reason: "Team passed" });
    assert.equal(currentGame(skipped).records[0]!.outcome, "skipped");
    assert.deepEqual(skipped.audit.at(-1)!.data, { reason: "Team passed", stepId: "ban-survivor-1" });
  });

  it("Admin override still cannot lock an illegal character", () => {
    expectCode("WRONG_CHARACTER_SIDE", () => send(start(), { type: "ADMIN_LOCK", characterId: "hunter-01", reason: "test" }));
  });

  it("rules are locked for teams, but Admin can reorder the unexecuted suffix", () => {
    const match = lock(start());
    const rules = structuredClone(match.rules);
    const hunterBan = rules.steps.splice(1, 1)[0]!;
    rules.steps.push(hunterBan);
    expectCode("FORBIDDEN", () => send(match, { type: "EDIT_RULES", rules, reason: "Change" }, teamA));
    const edited = send(match, { type: "EDIT_RULES", rules, reason: "Custom draft order" });
    assert.equal(currentStep(edited)?.id, "pick-survivor-1");
    assert.equal(currentGame(edited).phase, "pick");
    assert.equal(currentGame(edited).turn!.deadlineAt, currentGame(match).turn!.deadlineAt);
    assert.equal(edited.audit.at(-1)!.kind, "EDIT_RULES");
    assert.equal(finishGame(edited).status, "finished");
  });

  it("rejects a rule edit that rewrites an executed step", () => {
    const match = lock(start());
    const rules = structuredClone(match.rules);
    rules.steps.reverse();
    expectCode("INVALID_RULES", () => send(match, { type: "EDIT_RULES", rules, reason: "Rewrite history" }));
  });

  it("finishes safely if Admin removes every remaining ban after all picks", () => {
    let match = start(fixture("bo1", p => {
      p.rules.steps = [...p.rules.steps.filter(s => s.action === "pick"), ...p.rules.steps.filter(s => s.action === "ban")];
    }));
    for (let n = 0; n < 5; n++) match = lock(match);
    const rules = structuredClone(match.rules);
    rules.banCounts = { survivor: 0, hunter: 0 };
    rules.steps = rules.steps.filter(step => step.action === "pick");
    const edited = send(match, { type: "EDIT_RULES", rules, reason: "Cancel remaining bans" });
    assert.equal(edited.status, "finished");
    assert.equal(currentGame(edited).turn, null);
    assert.equal(currentGame(edited).records.length, 5);
    const undone = send(edited, { type: "UNDO", reason: "Restore ban stage" });
    assert.equal(currentGame(undone).phase, "ban");
    assert.equal(currentStep(undone)?.id, "ban-survivor-1");
  });

  it("timer rule change applies immediately and Undo restores old rules", () => {
    const match = start();
    const rules = structuredClone(match.rules);
    rules.timer.enabled = false;
    const edited = send(match, { type: "EDIT_RULES", rules, reason: "Pause timer" });
    assert.equal(currentGame(edited).turn!.deadlineAt, null);
    const undone = send(edited, { type: "UNDO", reason: "Restore timer" });
    assert.equal(undone.rules.timer.enabled, true);
    assert.equal(currentGame(undone).turn!.deadlineAt, undone.updatedAt + 45_000);
  });

  it("single-game rule edits cannot enable global ban", () => {
    const match = start();
    const rules = structuredClone(match.rules);
    rules.globalBan.enabled = true;
    assert.equal(send(match, { type: "EDIT_RULES", rules, reason: "Imported" }).rules.globalBan.enabled, false);
  });

  it("between-game edits do not modify a completed game's rule snapshot", () => {
    const match = finishGame(start(fixture("bo3")));
    const rules = structuredClone(match.rules);
    rules.timer.seconds = 90;
    const edited = send(match, { type: "EDIT_RULES", rules, reason: "Longer later games" });
    assert.equal(edited.games[0]!.rulesSnapshot.timer.seconds, 45);
    const next = nextGame(edited);
    assert.equal(currentGame(next).rulesSnapshot.timer.seconds, 90);
    assert.equal(currentGame(next).turn!.deadlineAt, next.updatedAt + 90_000);
  });

  it("rejects global-policy edits that conflict with an already locked current pick", () => {
    let match = finishGame(start(fixture("bo3", p => { p.rules.globalBan.enabled = false; })));
    match = nextGame(match);
    match = lock(lock(lock(match)));
    const rules = structuredClone(match.rules);
    rules.globalBan.enabled = true;
    expectCode("INVALID_RULES", () => send(match, { type: "EDIT_RULES", rules, reason: "Enable carryover" }));
  });

  it("permits side swaps before first lock, including Bo1", () => {
    const changed = send(start(), { type: "SET_SIDES", survivorTeam: "B", reason: "Swap sides" });
    assert.deepEqual(currentGame(changed).sides, { survivor: "B", hunter: "A" });
    const done = finishGame(changed);
    assert.ok(currentGame(done).records.filter(r => r.action === "pick" && r.characterSide === "survivor").every(r => r.team === "B"));
    assert.equal(done.status, "finished");
  });

  it("rejects side swaps after actions, and requires reset first", () => {
    const match = lock(start());
    expectCode("SIDES_LOCKED", () => send(match, { type: "SET_SIDES", survivorTeam: "B", reason: "Swap" }));
    const reset = send(match, { type: "RESET_GAME", reason: "Redraft on new sides" });
    assert.equal(currentGame(send(reset, { type: "SET_SIDES", survivorTeam: "B", reason: "Swap" })).sides.survivor, "B");
  });

  it("rule edit and side change are rejected after finish until Undo/Reset", () => {
    const done = finishGame(start());
    expectCode("MATCH_FINISHED", () => send(done, { type: "EDIT_RULES", rules: done.rules, reason: "Change" }));
    expectCode("MATCH_FINISHED", () => send(done, { type: "SET_SIDES", survivorTeam: "B", reason: "Change" }));
  });
});
