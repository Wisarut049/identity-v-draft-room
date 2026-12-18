import { rosterEntrySchema, rosterLibrarySchema } from '../domain/schema.ts';
import { editorMembers, withMembers } from '../domain/roster.ts';
import type { BroadcastTeam } from '../domain/types.ts';

export interface SavedTeam { id: string; name: string; roster: BroadcastTeam; draft?: true | undefined }
export interface TeamStorage { getItem(key: string): string | null; setItem(key: string, value: string): void }
export const TEAM_LIBRARY_KEY = 'manor-team-library';
export function loadTeams(storage: TeamStorage): SavedTeam[] {
  const raw = storage.getItem(TEAM_LIBRARY_KEY);
  return rosterLibrarySchema.parse(raw ? JSON.parse(raw) : { schemaVersion: 1, teams: [] }).teams;
}
export function prepareTeam(value: SavedTeam): SavedTeam {
  const entry = { id: value.id, name: value.name, roster: withMembers(value.roster, editorMembers(value.roster)) };
  const ready = rosterEntrySchema.safeParse(entry);
  return ready.success ? ready.data : rosterLibrarySchema.parse({ schemaVersion: 1, teams: [{ ...entry, draft: true }] }).teams[0]!;
}
function writeTeams(storage: TeamStorage, teams: SavedTeam[]): SavedTeam[] {
  const parsed = rosterLibrarySchema.parse({ schemaVersion: 1, teams });
  storage.setItem(TEAM_LIBRARY_KEY, JSON.stringify(parsed));
  return parsed.teams;
}
/** Read the latest collection on every write: saving a team must not replace other teams. */
export function saveTeam(storage: TeamStorage, value: SavedTeam): { team: SavedTeam; teams: SavedTeam[] } {
  const team = prepareTeam(value), teams = loadTeams(storage);
  const index = teams.findIndex(t => t.id === team.id);
  if (index < 0) teams.push(team); else teams[index] = team;
  return { team, teams: writeTeams(storage, teams) };
}
export function deleteTeam(storage: TeamStorage, id: string): SavedTeam[] {
  return writeTeams(storage, loadTeams(storage).filter(t => t.id !== id));
}
export function importTeams(storage: TeamStorage, input: unknown): SavedTeam[] {
  const incoming = rosterLibrarySchema.parse(input), teams = loadTeams(storage);
  for (const team of incoming.teams) {
    const index = teams.findIndex(t => t.id === team.id);
    if (index < 0) teams.push(team); else teams[index] = team;
  }
  return writeTeams(storage, teams);
}
export function readTeams(): SavedTeam[] {
  try { return loadTeams(localStorage); } catch { return []; }
}
