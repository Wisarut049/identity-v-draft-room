import { nextGame } from "./helpers.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentGame, dispatch, publicMatch } from "../src/domain/index.ts";
import { defaultBroadcast } from "../src/domain/broadcast.ts";
import { admin, expectCode, finishGame, fixture, lock, send, spectator, start, teamA, teamB } from "./helpers.ts";

describe("Broadcast metadata with authoritative draft state", () => {
  it("syncs map selection and 3D display mode with backwards-compatible optional fields", () => {
    const broadcast = defaultBroadcast(); broadcast.mapId = "arms-factory"; broadcast.renderMode = "artwork";
    const next = send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Choose a bundled map" });
    assert.equal(publicMatch(next, spectator).games[0]!.broadcast?.mapId, "arms-factory");
    assert.equal(publicMatch(next, spectator).games[0]!.broadcast?.renderMode, "artwork");
    const old = structuredClone(broadcast); delete old.mapId; delete old.renderMode;
    assert.ok(send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast: old, reason: "Older settings" }));
    broadcast.mapId = "not-a-map";
    expectCode("INVALID_INPUT", () => send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Invalid map" }));
  });
  it("opens old rooms without metadata and permits Admin to set it", () => {
    const old = fixture();
    assert.equal(currentGame(old).broadcast, undefined);
    const broadcast = defaultBroadcast(); broadcast.mapName = "Sacred Heart Hospital";
    broadcast.teams.A.survivorNames = ["Mint", "Beam", "Zane", "Four"];
    const next = send(old, { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Prepare stream" });
    assert.equal(currentGame(next).broadcast?.mapName, broadcast.mapName);
    assert.equal(next.audit.at(-1)?.kind, "SET_BROADCAST");
    assert.equal(currentGame(old).broadcast, undefined);
    assert.deepEqual(publicMatch(next, spectator).games[0]!.broadcast, broadcast);
  });
  it("denies both teams and spectators", () => {
    for (const actor of [teamA, teamB, spectator]) expectCode("FORBIDDEN", () => send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast: defaultBroadcast(), reason: "Denied" }, actor));
  });
  it("does not reset the clock, change the turn, reveal a choice or alter rules", () => {
    const active = send(start(), { type: "SELECT_CHARACTER", characterId: "survivor-01" }, teamB);
    const next = send(active, { type: "SET_BROADCAST", gameNumber: 1, broadcast: defaultBroadcast(), reason: "Set player names" });
    assert.deepEqual(currentGame(next).turn, currentGame(active).turn);
    assert.deepEqual(currentGame(next).plan, currentGame(active).plan);
    assert.deepEqual(next.rules, active.rules);
    assert.equal(publicMatch(next, spectator).games[0]!.turn!.selection, null);
  });
  it("Undo restores metadata without removing the audit history", () => {
    const before = fixture();
    const next = send(before, { type: "SET_BROADCAST", gameNumber: 1, broadcast: defaultBroadcast(), reason: "Setup" });
    const undone = send(next, { type: "UNDO", reason: "Incorrect setup" });
    assert.equal(currentGame(undone).broadcast, undefined);
    assert.equal(undone.audit.at(-2)?.kind, "SET_BROADCAST");
    assert.equal(undone.audit.at(-1)?.kind, "UNDO");
  });
  it("allows final scoreboard edits without reopening finished Bo1", () => {
    const done = finishGame(start());
    const broadcast = defaultBroadcast(); broadcast.showScores = true; broadcast.teams.A.wins = 1;
    const next = send(done, { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Final graphic" });
    assert.equal(next.status, "finished");
    assert.equal(next.games.length, 1);
    assert.deepEqual(currentGame(next).records, currentGame(done).records);
    assert.equal(currentGame(next).turn, null);
  });
  it("retains the stage setup on reset and keeps previous games independent", () => {
    const broadcast = defaultBroadcast(); broadcast.mapName = "Map 1";
    let match = send(finishGame(start(fixture("bo3"))), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Map 1" });
    match = nextGame(match);
    const second = structuredClone(broadcast); second.mapName = "Map 2";
    match = send(match, { type: "SET_BROADCAST", gameNumber: 2, broadcast: second, reason: "Map 2" });
    match = send(lock(match), { type: "RESET_GAME", reason: "Restart" });
    assert.equal(match.games[0]!.broadcast?.mapName, "Map 1");
    assert.equal(match.games[1]!.broadcast?.mapName, "Map 2");
    assert.equal(match.games[1]!.records.length, 0);
    assert.equal(match.games[1]!.sides.survivor, "B");
  });
  it("rejects stale writes instead of overwriting another Admin", () => {
    const before = fixture(); const payload = { type: "SET_BROADCAST" as const, gameNumber: 1, broadcast: defaultBroadcast(), reason: "Setup", expectedRevision: before.revision };
    const next = dispatch(before, payload, admin, { now: before.updatedAt + 1 });
    expectCode("STALE_REVISION", () => dispatch(next, payload, admin, { now: next.updatedAt + 1 }));
  });
  it("rejects a broadcast form left open from a previous game", () => {
    const match = nextGame(finishGame(start(fixture("bo3"))));
    expectCode("GAME_CHANGED", () => send(match, { type: "SET_BROADCAST", gameNumber: 1, broadcast: defaultBroadcast(), reason: "Old form" }));
    assert.equal(match.games[1]!.broadcast, undefined);
  });
  it("validates names, roster length, scores, unknown fields and artwork IDs", () => {
    for (const change of [
      (b: any) => { b.eventName = "x".repeat(101); },
      (b: any) => { b.teams.A.survivorNames = ["One"]; },
      (b: any) => { b.teams.B.wins = -1; },
      (b: any) => { b.teams.B.draws = 1.5; },
      (b: any) => { b.rules = {}; },
    ]) { const broadcast = defaultBroadcast(); change(broadcast); expectCode("INVALID_INPUT", () => send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Invalid" })); }
    const broadcast = defaultBroadcast(); broadcast.characterArt.unknown = "/images/figure.png";
    expectCode("UNKNOWN_CHARACTER", () => send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Unknown" }));
  });
  it("accepts supported artwork while rejecting script, credential and traversal URLs", () => {
    for (const path of ["javascript:alert(1)", "data:text/html,<script>", "http://image.test/a.png", "https://user:secret@image.test/a.png", "/images/../private", "//image.test/a.png"]) {
      const broadcast = defaultBroadcast(); broadcast.backgroundPath = path;
      expectCode("INVALID_INPUT", () => send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Invalid image" }));
    }
    const broadcast = defaultBroadcast(); broadcast.characterArt["survivor-01"] = "/images/gardener.png"; broadcast.teams.A.logoPath = "https://images.example.com/team.png";
    assert.equal(currentGame(send(fixture(), { type: "SET_BROADCAST", gameNumber: 1, broadcast, reason: "Artwork" })).broadcast?.teams.A.logoPath, broadcast.teams.A.logoPath);
  });
});
