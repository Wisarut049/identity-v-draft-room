import data from '../data/spawn-regions.json' with { type: 'json' };
import type { SpawnPosition } from './types.ts';

export interface SpawnRegion { id: string; label: string; rect: number[] }
export interface SpawnRegionMap {
  version: number; imagePath: string; width: number; height: number;
  sourcePage: string; sourceImage: string; checkedAt: string; regions: SpawnRegion[];
}
export const spawnRegionMaps = data as Record<string, SpawnRegionMap>;
export function regionMapFor(mapId: string | undefined): SpawnRegionMap | undefined {
  return mapId && Object.hasOwn(spawnRegionMaps, mapId) ? spawnRegionMaps[mapId] : undefined;
}
/** Coordinates mark the display centre of an area, not an exact in-game spawn point. */
export function regionPosition(map: SpawnRegionMap, region: SpawnRegion): SpawnPosition {
  const [x, y, w, h] = region.rect as [number, number, number, number];
  return { x: (x + w / 2) / map.width, y: (y + h / 2) / map.height, floor: 0, zoneId: region.id };
}
export function regionAt(map: SpawnRegionMap, position: SpawnPosition): SpawnRegion | undefined {
  if (position.floor !== 0) return undefined;
  if (position.zoneId !== undefined) return map.regions.find(r => r.id === position.zoneId);
  const px = position.x * map.width, py = position.y * map.height;
  return map.regions.find(r => {
    const [x, y, w, h] = r.rect as [number, number, number, number];
    return px >= x && px < x + w && py >= y && py < y + h;
  });
}
