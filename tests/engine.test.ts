import { nextGame } from "./helpers.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentGame, currentStep, dispatch, phaseOf, characterStatus, availableCharacters, globalBannedIds } from "../src/domain/index.ts";
import { actorForTurn, expectCode, finishGame, fixture, lock, send, start, teamA, teamB } from "./helpers.ts";

describe("data-driven state machine", () => {
  it("starts in waiting and only Admin can start", () => {
    const match = fixture();
    assert.equal(phaseOf(match), "waiting");
    expectCode("FORBIDDEN", () => send(match, { type: "START_MATCH" }, teamA));
    const started = start(match);
    assert.equal(phaseOf(started), "ban");
    assert.equal(currentStep(started)?.team, "B");
  });

  it("does not consume a character until Confirm/Lock", () => {
    const match = start();
    const selected = send(match, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB);
    assert.equal(currentGame(selected).records.length, 0);
    assert.equal(currentStep(selected)?.id, "ban-survivor-1");
    assert.equal(characterStatus(selected, "survivor-01"), "available");
    const confirmed = send(selected, { type: "CONFIRM_SELECTION" }, teamB);
    assert.equal(characterStatus(confirmed, "survivor-01"), "banned");
    assert.equal(currentStep(confirmed)?.id, "ban-hunter-1");
  });

  it("Bo1 finishes immediately with exactly four survivor picks and one hunter pick", () => {
    const done = finishGame(start());
    assert.equal(done.status, "finished");
    assert.equal(phaseOf(done), "finished");
    assert.equal(done.games.length, 1);
    assert.equal(currentGame(done).phase, "locked");
    assert.equal(currentGame(done).turn, null);
    assert.equal(currentGame(done).records.filter(r => r.action === "pick" && r.characterSide === "survivor").length, 4);
    assert.equal(currentGame(done).records.filter(r => r.action === "pick" && r.characterSide === "hunter").length, 1);
    expectCode("MATCH_FINISHED", () => send(done, { type: "NEXT_GAME" }));
    expectCode("NO_ACTIVE_TURN", () => send(done, { type: "CONFIRM_SELECTION" }, teamA));
  });

  it("Bo1 forcibly disables global bans supplied by an import", () => {
    const match = fixture("bo1", p => { p.rules.globalBan.enabled = true; });
    assert.equal(match.rules.globalBan.enabled, false);
    assert.equal(currentGame(match).rulesSnapshot.globalBan.enabled, false);
    const done = finishGame(start(match));
    assert.equal(globalBannedIds(done.games, 1, done.rules).size, 0);
  });

  it("supports zero bans with pick as its first state", () => {
    const match = start(fixture("bo1", p => {
      p.rules.banCounts = { survivor: 0, hunter: 0 };
      p.rules.steps = p.rules.steps.filter(s => s.action === "pick");
    }));
    assert.equal(phaseOf(match), "pick");
    assert.equal(currentGame(finishGame(match)).records.length, 5);
  });

  it("reads reordered steps verbatim, including pick → ban → pick", () => {
    const match = start(fixture("bo1", p => {
      const firstPick = p.rules.steps.splice(2, 1)[0]!;
      p.rules.steps.unshift(firstPick);
    }));
    assert.equal(phaseOf(match), "pick");
    const first = lock(match, "survivor-01");
    assert.equal(phaseOf(first), "ban");
    assert.equal(currentStep(first)?.id, "ban-survivor-1");
    expectCode("CHARACTER_UNAVAILABLE", () => lock(first, "survivor-01"));
    assert.equal(finishGame(first).status, "finished");
  });

  it("does not mutate the original state on success or failure", () => {
    const original = start();
    const copy = structuredClone(original);
    lock(original);
    expectCode("WRONG_TURN", () => send(original, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamA));
    assert.deepEqual(original, copy);
  });

  it("rejects missing selection, wrong turn, wrong side and unknown character", () => {
    const match = start();
    expectCode("NO_SELECTION", () => send(match, { type: "CONFIRM_SELECTION" }, teamB));
    expectCode("WRONG_TURN", () => send(match, { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamA));
    expectCode("WRONG_CHARACTER_SIDE", () => lock(match, "hunter-01"));
    expectCode("UNKNOWN_CHARACTER", () => lock(match, "missing"));
  });

  it("rejects already banned and already picked characters", () => {
    let match = lock(start(), "survivor-01");
    match = lock(match, "hunter-01");
    expectCode("CHARACTER_UNAVAILABLE", () => lock(match, "survivor-01"));
    match = lock(match, "survivor-02");
    expectCode("CHARACTER_UNAVAILABLE", () => lock(match, "survivor-02"));
  });

  it("rejects a duplicate/stale confirm after the first one commits", () => {
    const match = send(start(), { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB);
    const command = { type: "CONFIRM_SELECTION", expectedRevision: match.revision };
    const next = dispatch(match, command, teamB, { now: match.updatedAt + 1 });
    expectCode("STALE_REVISION", () => dispatch(next, command, teamB, { now: next.updatedAt + 1 }));
    assert.equal(currentGame(next).records.length, 1);
  });
});

describe("multi-game matches", () => {
  it("waits for Admin next game, alternates sides and finishes game three", () => {
    let match = finishGame(start(fixture("bo3")));
    assert.equal(match.status, "in_progress");
    assert.equal(phaseOf(match), "locked");
    expectCode("FORBIDDEN", () => send(match, { type: "NEXT_GAME" }, teamB));
    match = nextGame(match);
    assert.deepEqual(currentGame(match).sides, { survivor: "B", hunter: "A" });
    assert.equal(currentGame(match).number, 2);
    match = finishGame(match);
    match = finishGame(nextGame(match));
    assert.equal(match.status, "finished");
    assert.equal(match.games.length, 3);
    assert.deepEqual(currentGame(match).sides, { survivor: "A", hunter: "B" });
  });

  it("carries picks but not bans in the Bo3 sample preset", () => {
    let match = finishGame(start(fixture("bo3")));
    match = nextGame(match);
    assert.equal(characterStatus(match, "survivor-02"), "global_banned");
    assert.equal(characterStatus(match, "survivor-01"), "available");
    expectCode("CHARACTER_UNAVAILABLE", () => lock(match, "survivor-02"));
  });

  it("can carry only bans, or both picks and bans", () => {
    for (const carryPicks of [false, true]) {
      let match = finishGame(start(fixture("bo3", p => {
        p.rules.globalBan = { enabled: true, carryPicks, carryBans: true };
      })));
      match = nextGame(match);
      assert.equal(characterStatus(match, "survivor-01"), "global_banned");
      assert.equal(characterStatus(match, "survivor-02"), carryPicks ? "global_banned" : "available");
    }
  });

  it("can reuse all characters in later games when global ban is disabled", () => {
    let match = finishGame(start(fixture("bo3", p => { p.rules.globalBan.enabled = false; })));
    match = nextGame(match);
    assert.equal(availableCharacters(match, "survivor").length, match.catalog.filter(c => c.side === "survivor").length);
    assert.equal(finishGame(match).games[1]!.records[0]!.characterId, "survivor-01");
  });

  it("supports manual side assignments without changing the configured starting team", () => {
    let match = start(fixture("bo3", p => { p.config.sides = { mode: "manual", survivorTeams: ["B", "B", "A"] }; p.config.startingTeam = "A"; }));
    assert.equal(currentGame(match).sides.survivor, "B");
    assert.deepEqual(actorForTurn(match), teamA);
    match = nextGame(finishGame(match));
    assert.equal(currentGame(match).sides.survivor, "B");
  });

  for (const [format, count] of [["Bo5", 5], ["Custom", 2], ["Custom", 1]] as const) {
    it(`supports ${format} with ${count} game(s)`, () => {
      let match = start(fixture("bo3", p => { p.config.format = format; p.config.gameCount = count; }));
      for (let n = 0; n < count; n++) {
        if (n) match = nextGame(match);
        match = finishGame(match);
      }
      assert.equal(match.status, "finished");
      assert.equal(match.games.length, count);
    });
  }

  it("refuses next game while a draft is still active", () => {
    expectCode("INVALID_TRANSITION", () => send(start(fixture("bo3")), { type: "NEXT_GAME" }));
  });
});
