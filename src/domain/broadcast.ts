import type { BroadcastSettings, BroadcastTeam } from "./types.ts";

export function defaultBroadcast(): BroadcastSettings {
  const team = (): BroadcastTeam => ({ logoPath: "", wins: 0, draws: 0, survivorNames: ["", "", "", ""], hunterName: "" });
  return { eventName: "THE MANOR INVITATIONAL", roundLabel: "", mapName: "", mapImagePath: "", backgroundPath: "", renderMode: "artwork", showScores: false, teams: { A: team(), B: team() }, characterArt: {} };
}
