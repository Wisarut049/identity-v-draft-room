import characterData from "../data/character-media.json";
import mapData from "../data/maps.json";
import type { Character, CharacterMedia, GameMap, BroadcastSettings } from "../domain/types";

export const characterMedia = characterData as Record<string, CharacterMedia>;
export const mapCatalog: GameMap[] = mapData;
export const portraitPath = (character: Character) => characterMedia[character.id]?.portraitPath ?? character.imagePath;
export const artworkPath = (character: Character) => characterMedia[character.id]?.artworkPath ?? character.imagePath;
export function broadcastMap(settings?: BroadcastSettings): GameMap | undefined {
  if (!settings) return;
  return mapCatalog.find(map => settings.mapId ? map.id === settings.mapId : map.name.en.toLocaleLowerCase() === settings.mapName.toLocaleLowerCase());
}
