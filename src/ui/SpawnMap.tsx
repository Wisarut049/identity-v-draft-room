"use client";
import { useState, type CSSProperties } from 'react';
import type { Game, Locale, PublicMatch, SpawnPosition } from '../domain/types';
import { playerNameFor } from '../domain/players';
import { regionMapFor, regionPosition } from '../domain/spawn-regions';
import mapsData from '../data/maps.json';
import { portraitPath } from './media';

export default function SpawnMap({ match, game, locale, floor = 0, selected, onPlace }: {
  match: PublicMatch; game: Game; locale: Locale; floor?: number; selected?: string;
  onPlace?: ((position: SpawnPosition) => void) | undefined;
}) {
  const [ratio, setRatio] = useState(1);
  const map = mapsData.find(m => m.id === game.spawn?.mapId);
  const regions = game.spawn?.layout === 'regions' ? regionMapFor(map?.id) : undefined;
  const src = regions?.imagePath ?? (floor === 0 ? map?.layoutPath : map?.floors[floor - 1]?.imagePath);
  const placements = Object.entries(game.spawn?.positions ?? {}).filter(([, p]) => p.floor === (regions ? 0 : floor));
  const portrait = (id: string) => {
    const c = match.catalog.find(c => c.id === id); if (!c) return null;
    const name = playerNameFor(game, id);
    return <span key={id} className={`spawn-portrait ${c.side}`}><img src={portraitPath(c)} alt={c.name[locale]} draggable={false}/><strong title={name}>{name || (locale === 'th' ? 'ยังไม่ระบุผู้เล่น' : 'Unassigned')}</strong></span>;
  };
  return src ? <div className={`spawn-map-canvas ${regions ? 'region-map' : 'free-map'} ${onPlace && selected ? 'placing' : ''}`} style={{ aspectRatio: regions ? regions.width / regions.height : ratio, '--map-ratio': regions ? regions.width / regions.height : ratio } as CSSProperties} onClick={e => {
    if (regions || !onPlace || !selected) return;
    const rect = e.currentTarget.getBoundingClientRect();
    onPlace({ x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)), y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)), floor });
  }}>
    <img className="spawn-map-image" src={src} alt={map?.name[locale]} onLoad={e => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}/>
    {regions ? <div className="spawn-zones">{regions.regions.map(region => {
      const id = placements.find(([, p]) => p.zoneId === region.id)?.[0];
      const c = match.catalog.find(c => c.id === id);
      const label = `${locale === 'th' ? 'เขต' : 'Zone'} ${region.label}${id ? ` · ${playerNameFor(game, id)} · ${c?.name[locale]}` : ''}`;
      const className = `spawn-zone ${c?.side ?? ''} ${id ? 'occupied' : ''} ${id && id === selected ? 'selected' : ''}`;
      const [x,y,w,h] = region.rect as [number,number,number,number];
      const style = {left:`${x / regions.width * 100}%`,top:`${y / regions.height * 100}%`,width:`${w / regions.width * 100}%`,height:`${h / regions.height * 100}%`};
      const content = <><small className="zone-number">{region.label}</small>{id && portrait(id)}</>;
      return onPlace && selected ? <button type="button" key={region.id} style={style} className={className} aria-label={label} disabled={!!id && id !== selected} onClick={() => onPlace(regionPosition(regions, region))}>{content}</button> : <div key={region.id} style={style} className={className} aria-label={label}>{content}</div>;
    })}</div> : placements.map(([id, p]) => <span key={id} className={`spawn-marker ${id === selected ? 'selected' : ''}`} style={{left:`${p.x*100}%`,top:`${p.y*100}%`}}>{portrait(id)}</span>)}
  </div> : <div className="spawn-map-empty">{locale === 'th' ? 'รอ Admin เลือกแผนที่สำหรับจุดเกิด' : 'Waiting for the referee to choose a spawn map'}</div>;
}
