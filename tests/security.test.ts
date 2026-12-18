import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentGame, dispatch, publicMatch, roomView } from "../src/domain/index.ts";
import type { CommandPayload, Room } from "../src/domain/index.ts";
import { admin, expectCode, send, spectator, start, teamA, teamB } from "./helpers.ts";

describe("authorization boundary", () => {
  const privileged: CommandPayload[] = [
    { type: "START_MATCH" }, { type: "NEXT_GAME" }, { type: "RESET_GAME", reason: "test" },
    { type: "UNDO", reason: "test" }, { type: "SKIP_TURN", reason: "test" },
    { type: "ADD_TIME", seconds: 5, reason: "test" }, { type: "SET_SIDES", survivorTeam: "B", reason: "test" },
    { type: "ADMIN_LOCK", characterId: "survivor-01", reason: "test" },
  ];
  for (const command of privileged) {
    it(`denies ${command.type} to teams and spectators`, () => {
      const match = start();
      for (const actor of [teamA, teamB, spectator]) expectCode("FORBIDDEN", () => send(match, command, actor));
    });
  }
  it("spectators cannot select or confirm and Admin uses an explicit override", () => {
    for (const actor of [spectator, admin]) {
      expectCode("FORBIDDEN", () => send(start(), { type: "SELECT_CHARACTER", characterId: "survivor-01" }, actor));
      expectCode("FORBIDDEN", () => send(start(), { type: "CONFIRM_SELECTION" }, actor));
    }
  });
  it("rejects injected identity, time, side and unknown payload properties", () => {
    const match = start();
    const base = { type: "SELECT_CHARACTER", characterId: "survivor-01", expectedRevision: match.revision };
    for (const injection of [{ role: "admin" }, { teamId: "B" }, { now: 0 }, { characterSide: "hunter" }, { confirmed: true }]) {
      expectCode("INVALID_INPUT", () => dispatch(match, { ...base, ...injection }, teamA, { now: match.updatedAt + 1 }));
    }
  });
  it("rejects malformed commands, blank reasons, and unbounded time extensions", () => {
    const match = start();
    for (const command of [null, {}, { type: "HACK", expectedRevision: match.revision },
      { type: "RESET_GAME", reason: "  ", expectedRevision: match.revision },
      { type: "ADD_TIME", seconds: 3601, reason: "test", expectedRevision: match.revision },
      { type: "CONFIRM_SELECTION", expectedRevision: -1 }]) {
      expectCode("INVALID_INPUT", () => dispatch(match, command, admin, { now: match.updatedAt + 1 }));
    }
  });
});

describe("safe snapshots for reconnect and spectators", () => {
  it("hides provisional choices from the opposing team and audience", () => {
    const match = send(start(), { type: "SELECT_CHARACTER", characterId: "survivor-03" }, teamB);
    assert.equal(publicMatch(match, teamB).games[0]!.turn!.selection?.characterId, "survivor-03");
    assert.equal(publicMatch(match, admin).games[0]!.turn!.selection?.characterId, "survivor-03");
    for (const actor of [teamA, spectator]) assert.equal(publicMatch(match, actor).games[0]!.turn!.selection, null);
    assert.equal(match.audit.length, 1);
  });
  it("omits secrets, private undo data, and session identities from RoomView", () => {
    const match = start();
    const access = { tokenHash: "SECRET-HASH", version: 1 };
    const room: Room = { id: "room-1", createdAt: match.createdAt, access: { admin: access, teamA: access, teamB: access, spectator: access }, match };
    const view = roomView(room, spectator, match.updatedAt + 100);
    const serialized = JSON.stringify(view);
    assert.equal(view.serverNow, match.updatedAt + 100);
    for (const secret of ["SECRET-HASH", "tokenHash", "undoStack", "admin-session"]) assert.equal(serialized.includes(secret), false);
  });
  it("returns detached snapshots with the latest revision and server deadline", () => {
    const match = start();
    const view = publicMatch(match, spectator);
    assert.equal(view.revision, match.revision);
    assert.equal(view.games[0]!.turn!.deadlineAt, currentGame(match).turn!.deadlineAt);
    view.config.teams.A.name = "Changed";
    view.games[0]!.plan.reverse();
    view.audit.length = 0;
    assert.equal(match.config.teams.A.name, "Team A");
    assert.equal(match.audit.length, 1);
    assert.equal(currentGame(match).plan[0]!.id, "ban-survivor-1");
  });
});
