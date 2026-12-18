"use client";
import { useState } from "react";
import { Check, Image as ImageIcon, Map as MapIcon, Search, ZoomIn, ZoomOut } from "lucide-react";
import type { Character, GameMap, Locale, Side } from "../domain/types";
import { artworkPath, characterMedia, mapCatalog, portraitPath } from "./media";
import CharacterArtwork from "./CharacterArtwork";

export function MapGallery({ locale, selectedId, onSelect }: { locale: Locale; selectedId?: string | undefined; onSelect?: (map: GameMap) => void }) {
  const t = (th: string, en: string) => locale === "th" ? th : en;
  const [focus, setFocus] = useState(selectedId || mapCatalog[0]?.id || "");
  const [query, setQuery] = useState("");
  const [extra, setExtra] = useState(!!selectedId && !mapCatalog.find(m => m.id === selectedId)?.competition);
  const [layer, setLayer] = useState("scene");
  const [zoom, setZoom] = useState(1);
  const map = mapCatalog.find(m => m.id === focus);
  const layers = map ? [{ id: "scene", label: t("ภาพฉาก", "Scene"), src: map.scenePath }, { id: "layout", label: t("แผนผังมุมบน", "Overview"), src: map.layoutPath }, ...map.floors.map((floor, i) => ({ id: `floor-${i}`, label: floor.name[locale], src: floor.imagePath }))] : [];
  const current = layers.find(l => l.id === layer) ?? layers[0];
  return <div className="map-gallery">
    <div className="asset-controls"><label className="asset-search"><Search size={16}/><input aria-label={t("ค้นหาแมพ", "Search maps")} value={query} placeholder={t("ค้นหาแมพ…", "Search maps…")} onChange={e => setQuery(e.target.value)}/></label><label className="asset-check"><input type="checkbox" checked={extra} onChange={e => setExtra(e.target.checked)}/>{t("รวมแมพอื่นและแบบพิเศษ", "Include other maps & variants")}</label></div>
    <div className="map-grid">{mapCatalog.filter(m => (extra || m.competition) && `${m.name.en} ${m.name.th}`.toLowerCase().includes(query.toLowerCase())).map(m => <button type="button" key={m.id} className={`map-card ${focus === m.id ? "focused" : ""}`} onClick={() => { setFocus(m.id); setLayer("scene"); setZoom(1); }} aria-pressed={focus === m.id}><img src={m.scenePath} alt="" loading="lazy"/><span><strong>{m.name[locale]}</strong><small>{m.name.en}</small></span>{selectedId === m.id && <Check size={16}/>}</button>)}</div>
    {map && current && <section className="map-detail"><div className="asset-detail-head"><div><small>{map.competition ? t("คลังแมพแข่งขัน", "TOURNAMENT MAP POOL") : t("แมพอื่น / แบบพิเศษ", "OTHER MAP / VARIANT")}</small><h3>{map.name[locale]}</h3></div>{onSelect && <button type="button" className="secondary-btn" onClick={() => onSelect(map)}><Check size={15}/>{selectedId === map.id ? t("เลือกแล้ว", "Selected") : t("ใช้แมพนี้", "Use this map")}</button>}</div><div className="map-layer-tabs" aria-label={t("มุมมองแผนที่", "Map view")}>{layers.map(item => <button type="button" key={item.id} className={current.id === item.id ? "selected" : ""} aria-pressed={current.id === item.id} onClick={() => { setLayer(item.id); setZoom(1); }}>{item.label}</button>)}<span className="map-zoom"><button type="button" disabled={zoom <= 1} aria-label={t("ย่อ", "Zoom out")} onClick={() => setZoom(z => Math.max(1, z - .5))}><ZoomOut size={16}/></button><small>{zoom * 100}%</small><button type="button" disabled={zoom >= 3} aria-label={t("ขยาย", "Zoom in")} onClick={() => setZoom(z => Math.min(3, z + .5))}><ZoomIn size={16}/></button></span></div><div className="map-canvas" tabIndex={0} aria-label={t("เลื่อนเพื่อดูแผนที่", "Scrollable map view")}><img src={current.src} alt={`${map.name[locale]} · ${current.label}`} style={{ width: `${zoom * 100}%` }} draggable={false}/></div><p className="asset-source">{t("ภาพและแผนผัง: Identity V / BWIKI • แผนผังใช้ประกอบการดูสนาม อาจต่างจากแพตช์เกม", "Images & layouts: Identity V / BWIKI • Reference layouts may differ from the current game patch")} · <a href={map.sourcePage} target="_blank" rel="noreferrer">{t("แหล่งที่มา", "Source")}</a></p></section>}
  </div>;
}

export default function AssetLibrary({ locale, catalog, initialMapId, initialTab = "characters" }: { locale: Locale; catalog: Character[]; initialMapId?: string | undefined; initialTab?: "characters" | "maps" }) {
  const t = (th: string, en: string) => locale === "th" ? th : en;
  const [tab, setTab] = useState(initialTab);
  const [side, setSide] = useState<Side>("survivor");
  const [query, setQuery] = useState("");
  const [characterId, setCharacterId] = useState(catalog[0]?.id ?? "");
  const character = catalog.find(c => c.id === characterId);
  const media = character ? characterMedia[character.id] : undefined;
  return <div className="asset-library"><div className="library-tabs"><button type="button" className={tab === "characters" ? "selected" : ""} aria-pressed={tab === "characters"} onClick={() => setTab("characters")}><ImageIcon size={17}/>{t("ตัวละคร", "Characters")} <small>{catalog.length}</small></button><button type="button" className={tab === "maps" ? "selected" : ""} aria-pressed={tab === "maps"} onClick={() => setTab("maps")}><MapIcon size={17}/>{t("แผนที่", "Maps")} <small>{mapCatalog.length}</small></button></div>
    {tab === "maps" ? <MapGallery locale={locale} selectedId={initialMapId}/> : <><div className="asset-controls"><label className="asset-search"><Search size={16}/><input aria-label={t("ค้นหาตัวละคร", "Search characters")} placeholder={t("ค้นหาชื่อไทย / อังกฤษ…", "Search characters…")} value={query} onChange={e => setQuery(e.target.value)}/></label><select aria-label={t("ฝั่งตัวละคร", "Character faction")} value={side} onChange={e => { const next = e.target.value as Side; setSide(next); setCharacterId(catalog.find(c => c.side === next)?.id ?? ""); }}><option value="survivor">Survivors</option><option value="hunter">Hunters</option></select></div><div className="character-library-layout"><div className="asset-character-grid">{catalog.filter(c => c.side === side && `${c.name.en} ${c.name.th}`.toLowerCase().includes(query.toLowerCase())).map(c => <button type="button" className={characterId === c.id ? "selected" : ""} aria-pressed={characterId === c.id} key={c.id} onClick={() => setCharacterId(c.id)}><img src={portraitPath(c)} alt="" loading="lazy"/><strong>{c.name[locale]}</strong><small>2D</small></button>)}</div>{character && <section className="asset-character-detail"><div className="asset-detail-head"><div><small>{character.side.toUpperCase()}</small><h3>{character.name[locale]}</h3><p>{character.name.en}</p></div></div><div className="asset-model-stage"><CharacterArtwork src={artworkPath(character)} name={character.name[locale]} frame={media?.artworkFrame}/></div><p className="asset-source">{t("ภาพเต็มตัว 2D จากทางการ", "Official 2D character artwork")}</p>{media && <a className="asset-source" href={media.sourcePage} target="_blank" rel="noreferrer">{t("ดูแหล่งข้อมูลทางการ", "Official source")}</a>}</section>}</div></>}
    <p className="asset-source library-credit">{t("ภาพตัวละคร © NetEase • ภาพแมพจาก BWIKI ระบุให้เครดิตและไม่ใช้เชิงพาณิชย์ ดูรายละเอียดใน ASSET_CREDITS.md", "Character artwork © NetEase • BWIKI map images require attribution and noncommercial use. See ASSET_CREDITS.md.")}</p>
  </div>;
}
