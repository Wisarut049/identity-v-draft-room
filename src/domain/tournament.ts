import { eligibleMembers, normalizedName } from './roster.ts';
import maps from '../data/maps.json' with { type: 'json' };
import type { Actor, Command, Game, JsonValue, SpawnDraft, TeamId } from './types.ts';
import { requireThat } from './errors.ts';
import { defaultBroadcast } from './broadcast.ts';
import { regionMapFor, regionAt, regionPosition } from './spawn-regions.ts';

export function blankSpawn(mapId = ''): SpawnDraft { return { mapId, layout: regionMapFor(mapId) ? 'regions' : 'free', phase: 'selecting', positions: {}, lockedTeams: [] }; }
export function applyTournamentCommand(game: Game, command: Command, actor: Actor, now: number): JsonValue {
  if ('gameNumber' in command) requireThat(command.gameNumber === game.number, 'GAME_CHANGED', 'The game changed; refresh before submitting');
  if (command.type === 'SET_SCENE') {
    game.broadcast ??= defaultBroadcast();
    if (command.floor !== undefined) {
      const map = maps.find(m => m.id === game.spawn?.mapId);
      requireThat(map && command.floor <= map.floors.length && (game.spawn?.layout !== 'regions' || command.floor === 0), "INVALID_FLOOR", "Area selection uses the map overview");
      game.broadcast.spawnFloor = command.floor;
    }
    const before = game.broadcast.scene ?? 'auto';
    game.broadcast.scene = command.scene;
    return { before, after: command.scene, floor: game.broadcast.spawnFloor ?? 0 };
  }
  requireThat(game.phase === 'locked', 'DRAFT_INCOMPLETE', 'Complete the character draft first');
  if (command.type === 'ASSIGN_PLAYERS') {
    requireThat(!game.score, 'SCORE_LOCKED', 'Undo the score before changing players');
    const team = command.teamId;
    requireThat(actor.role === 'admin' || (actor.role === 'team' && actor.teamId === team), 'FORBIDDEN', 'Assign only your own team');
    requireThat(!game.players?.lockedTeams.includes(team), 'PLAYERS_LOCKED', 'Ask the referee to reopen player assignment');
    requireThat(!game.spawn || (!Object.keys(game.spawn.positions).length && !game.spawn.lockedTeams.length), 'SPAWNS_LOCKED', 'Reopen player assignment to clear existing spawn positions first');
    const ids = game.records.filter(r => r.action === 'pick' && r.team === team && r.characterId).map(r => r.characterId!);
    requireThat(ids.length === Object.keys(command.names).length && ids.every(id => command.names[id]), 'PLAYER_ASSIGNMENT_INVALID', 'Assign one name to each of your locked characters');
    const normalized = Object.values(command.names).map(n => n.normalize('NFKC').toLowerCase());
    requireThat(new Set(normalized).size === normalized.length, 'DUPLICATE_PLAYER', 'A player may control only one character per game');
    game.players ??= { phase: 'selecting', names: {}, lockedTeams: [] };
    const roster = game.broadcast?.teams[team];
    if (roster?.members) {
      const eligible = eligibleMembers(roster, game.sides.hunter === team ? 'hunter' : 'survivor');
      const chosen = ids.map(id => ({ id, member: eligible.find(m => normalizedName(m.name) === normalizedName(command.names[id]!)) }));
      requireThat(chosen.every(p => p.member), 'PLAYER_NOT_ELIGIBLE', 'Choose a registered player on this side; coaches cannot play');
      game.players.photos ??= {};
      for (const { id, member } of chosen) { game.players.names[id] = member!.name; game.players.photos[id] = member!.photoPath; }
    } else Object.assign(game.players.names, command.names);
    game.players.lockedTeams.push(team);
    if (game.players.lockedTeams.length === 2) game.players.phase = 'locked';
    return { team, names: Object.fromEntries(ids.map(id=>[id,game.players!.names[id]!])) };
  }
  if (command.type === 'REOPEN_PLAYERS') {
    requireThat(!game.score, 'SCORE_LOCKED', 'Undo the score before changing players');
    const before = game.players ?? null;
    game.players = { phase: 'selecting', names: { ...game.players?.names }, lockedTeams: [] };
    if (game.spawn) game.spawn = blankSpawn(game.spawn.mapId);
    game.broadcast ??= defaultBroadcast(); game.broadcast.scene = 'auto';
    return { before: before as unknown as JsonValue, reason: command.reason, spawnPositionsCleared: true };
  }
  // Persisted old rooms may have no player stage. New drafts always require it.
  if (command.type !== 'SET_SPAWN_MAP') requireThat(!game.players || game.players.phase === 'locked', 'PLAYERS_INCOMPLETE', 'Both teams must confirm their players first');
  if (command.type === 'RECORD_SCORE') {
    requireThat(!game.spawn || game.spawn.phase === 'locked', 'SPAWN_INCOMPLETE', 'Lock spawn positions before recording the score');
    const before = game.score ?? null;
    game.score = { ...command.scores, recordedAt: now, note: command.reason };
    return { before: before as unknown as JsonValue, after: game.score as unknown as JsonValue };
  }
  requireThat(!game.score, 'SCORE_LOCKED', 'Undo the recorded score before changing spawn positions');
  if (command.type === 'SET_SPAWN_MAP') {
    const map = maps.find(m => m.id === command.mapId)!;
    game.spawn = blankSpawn(map.id);
    game.broadcast ??= defaultBroadcast();
    Object.assign(game.broadcast, { mapId: map.id, mapName: map.name.en, mapImagePath: map.scenePath, scene: 'auto', spawnFloor: 0 });
    return { mapId: map.id, reason: command.reason };
  }
  if (command.type === 'SKIP_SPAWN') {
    game.spawn ??= blankSpawn();
    game.spawn.phase = 'locked';
    return { reason: command.reason, skipped: true };
  }
  const spawn = game.spawn;
  requireThat(spawn && spawn.phase === 'selecting', 'NO_SPAWN_TURN', 'Spawn selection is not open');
  requireThat(maps.some(m => m.id === spawn.mapId), 'SPAWN_MAP_REQUIRED', 'Referee must choose a map first');
  let team: TeamId;
  if (command.type === 'PLACE_SPAWN') {
    const record = game.records.find(r => r.action === 'pick' && r.characterId === command.characterId);
    requireThat(record, 'NOT_PICKED', 'Only a locked character can select a spawn');
    team = record.team;
    requireThat(actor.role === 'admin' || (actor.role === 'team' && actor.teamId === team), 'FORBIDDEN', 'A team may place only its own characters');
    requireThat(!spawn.lockedTeams.includes(team), 'SPAWNS_LOCKED', 'Team spawn positions are already locked');
    const map = maps.find(m => m.id === spawn.mapId)!;
    requireThat(command.position.floor <= map.floors.length && (spawn.layout !== 'regions' || command.position.floor === 0), 'INVALID_FLOOR', 'Area selection uses the map overview');
    let position = structuredClone(command.position);
    if (spawn.layout === 'regions') {
      const regions = regionMapFor(spawn.mapId);
      requireThat(regions, 'SPAWN_MAP_REQUIRED', 'No region data for this map');
      const region = regionAt(regions, position);
      requireThat(region, 'INVALID_SPAWN_ZONE', 'Choose an area that exists on this map');
      position = regionPosition(regions, region);
    } else {
      requireThat(position.zoneId === undefined, 'INVALID_SPAWN_ZONE', 'Manual maps do not have verified area IDs');
    }
    requireThat(!Object.entries(spawn.positions).some(([id, p]) => id !== command.characterId && (position.zoneId ? p.zoneId === position.zoneId : p.floor === position.floor && Math.hypot(p.x - position.x, p.y - position.y) < .025)), 'SPAWN_OCCUPIED', 'This spawn zone is already occupied');
    spawn.positions[command.characterId] = position;
    return { characterId: command.characterId, position: position as unknown as JsonValue };
  }
  requireThat(command.type === 'LOCK_SPAWNS', 'UNKNOWN_COMMAND', 'Unknown tournament command');
  team = command.teamId;
  requireThat(actor.role === 'admin' || (actor.role === 'team' && actor.teamId === team), 'FORBIDDEN', 'A team may lock only its own spawn positions');
  requireThat(!spawn.lockedTeams.includes(team), 'SPAWNS_LOCKED', 'Team spawn positions are already locked');
  const expected = team === game.sides.survivor ? 4 : 1;
  const picks = game.records.filter(r => r.team === team && r.action === 'pick' && r.characterId);
  requireThat(picks.length === expected && picks.every(r => spawn.positions[r.characterId!]), 'SPAWN_INCOMPLETE', 'Place every picked character before locking');
  spawn.lockedTeams.push(team);
  if (spawn.lockedTeams.length === 2) spawn.phase = 'locked';
  return { team, positions: Object.fromEntries(picks.map(r => [r.characterId!, spawn.positions[r.characterId!]!])) as unknown as JsonValue };
}
