import type { Game } from './types.ts';

/** Legacy fallback is used only for rooms that predate the assignment stage. */
export function playerNameFor(game: Game, characterId: string): string {
  if (game.players) return game.players.names[characterId] ?? '';
  const pick = game.records.find(r => r.action === 'pick' && r.characterId === characterId);
  if (!pick) return '';
  const roster = game.broadcast?.teams[pick.team];
  if (pick.characterSide === 'hunter') return roster?.hunterName ?? '';
  const picks = game.records.filter(r => r.action === 'pick' && r.characterSide === 'survivor');
  return roster?.survivorNames[picks.indexOf(pick)] ?? '';
}
