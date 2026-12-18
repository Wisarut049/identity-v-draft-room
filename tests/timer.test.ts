import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentGame, currentStep, remainingMs } from "../src/domain/index.ts";
import { expectCode, fixture, lock, send, start, system, teamA, teamB } from "./helpers.ts";

describe("server clock and timeout policies", () => {
  it("calculates remaining time from an absolute server deadline", () => {
    const match = start();
    assert.equal(currentGame(match).turn!.deadlineAt, match.updatedAt + 45_000);
    assert.equal(remainingMs(match, match.updatedAt + 5_000), 40_000);
    assert.equal(remainingMs(match, match.updatedAt + 50_000), 0);
  });

  it("disabled timer creates no deadline and cannot expire or add time", () => {
    const match = start(fixture("bo1", p => { p.rules.timer.enabled = false; }));
    assert.equal(remainingMs(match, match.updatedAt + 999_000), null);
    expectCode("TIMER_DISABLED", () => send(match, { type: "TIMEOUT" }, system));
    expectCode("TIMER_DISABLED", () => send(match, { type: "ADD_TIME", seconds: 10, reason: "test" }));
    const selected = send(match, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB, { now: match.updatedAt + 999_000 });
    assert.equal(currentGame(send(selected, { type: "CONFIRM_SELECTION" }, teamB)).records.length, 1);
  });

  it("requires a real expiration and prevents clients from triggering timeouts", () => {
    const match = start();
    expectCode("FORBIDDEN", () => send(match, { type: "TIMEOUT" }, teamA));
    expectCode("NOT_EXPIRED", () => send(match, { type: "TIMEOUT" }, system));
  });

  it("rejects select and confirm exactly at the deadline", () => {
    const match = start();
    const now = currentGame(match).turn!.deadlineAt!;
    expectCode("TURN_EXPIRED", () => send(match, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB, { now }));
    const selected = send(match, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB, { now: now - 1 });
    expectCode("TURN_EXPIRED", () => send(selected, { type: "CONFIRM_SELECTION" }, teamB, { now }));
  });

  it("wait_admin freezes the turn and clears provisional choice until Admin acts", () => {
    const selected = send(start(), { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB);
    const expired = send(selected, { type: "TIMEOUT" }, system, { now: currentGame(selected).turn!.deadlineAt! });
    assert.equal(currentStep(expired)?.id, "ban-survivor-1");
    assert.equal(currentGame(expired).turn!.awaitingAdmin, true);
    assert.equal(currentGame(expired).turn!.selection, null);
    expectCode("AWAITING_ADMIN", () => send(expired, { type: "SELECT_CHARACTER", characterId: "survivor-02" }, teamB));
    expectCode("AWAITING_ADMIN", () => send(expired, { type: "TIMEOUT" }, system));
    const resumed = send(expired, { type: "ADD_TIME", seconds: 20, reason: "Reconnect grace" });
    assert.equal(currentGame(resumed).turn!.deadlineAt, resumed.updatedAt + 20_000);
    assert.equal(currentGame(resumed).turn!.awaitingAdmin, false);
    assert.equal(currentGame(lock(resumed)).records.length, 1);
  });

  it("Admin can lock a legal character while waiting", () => {
    const match = start();
    const held = send(match, { type: "TIMEOUT" }, system, { now: currentGame(match).turn!.deadlineAt! });
    const locked = send(held, { type: "ADMIN_LOCK", characterId: "survivor-03", reason: "Referee decision" });
    assert.equal(currentGame(locked).records[0]!.source, "admin");
  });

  it("skip creates an explicit empty slot and advances", () => {
    const match = start(fixture("bo1", p => { p.rules.timer.onTimeout = "skip"; }));
    const skipped = send(match, { type: "TIMEOUT" }, system, { now: currentGame(match).turn!.deadlineAt! });
    assert.equal(currentGame(skipped).records[0]!.characterId, null);
    assert.equal(currentGame(skipped).records[0]!.outcome, "skipped");
    assert.equal(currentStep(skipped)?.id, "ban-hunter-1");
  });

  it("random timeout selects from server-filtered available candidates", () => {
    let match = start(fixture("bo1", p => { p.rules.timer.onTimeout = "random"; }));
    match = lock(match, "survivor-01");
    match = lock(match, "hunter-01");
    const expired = send(match, { type: "TIMEOUT" }, system, {
      now: currentGame(match).turn!.deadlineAt!,
      randomIndex: size => { assert.equal(size, match.catalog.filter(c => c.side === "survivor").length - 1); return 0; },
    });
    assert.equal(currentGame(expired).records[2]!.characterId, "survivor-02");
    assert.equal(currentGame(expired).records[2]!.source, "timeout");
  });

  it("fails closed if the server forgot the RNG or it returns an invalid index", () => {
    const match = start(fixture("bo1", p => { p.rules.timer.onTimeout = "random"; }));
    const now = currentGame(match).turn!.deadlineAt!;
    expectCode("RNG_REQUIRED", () => send(match, { type: "TIMEOUT" }, system, { now }));
    for (const value of [-1, 100, 0.5, NaN]) {
      expectCode("INVALID_RNG", () => send(match, { type: "TIMEOUT" }, system, { now, randomIndex: () => value }));
    }
  });

  it("late scheduler handles only one turn and gives the next turn its full duration", () => {
    const match = start(fixture("bo1", p => { p.rules.timer.onTimeout = "skip"; }));
    const now = currentGame(match).turn!.deadlineAt! + 200_000;
    const next = send(match, { type: "TIMEOUT" }, system, { now });
    assert.equal(currentGame(next).records.length, 1);
    assert.equal(currentGame(next).turn!.deadlineAt, now + 45_000);
  });

  it("all skipped turns still end Bo1 with explicit missing picks", () => {
    let match = start(fixture("bo1", p => { p.rules.timer.onTimeout = "skip"; }));
    while (currentStep(match)) match = send(match, { type: "TIMEOUT" }, system, { now: currentGame(match).turn!.deadlineAt! });
    assert.equal(match.status, "finished");
    assert.equal(currentGame(match).records.filter(record => record.outcome === "skipped").length, 7);
  });

  it("rejects regressing, infinite and fractional server timestamps", () => {
    const match = start();
    for (const now of [match.updatedAt - 1, Infinity, NaN, match.updatedAt + 0.5]) {
      expectCode("INVALID_TIME", () => send(match, { type: "SKIP_TURN", reason: "test" }, undefined, { now }));
    }
  });
});
