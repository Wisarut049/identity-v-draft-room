"use client";
import { useEffect, useState } from "react";
import { Ban, LockKeyhole, Shield, Swords } from "lucide-react";
import { defaultBroadcast } from "../domain/broadcast";
import type { BroadcastScene, BroadcastSettings, Game, Locale, PublicMatch, Side, TeamId } from "../domain/types";
import { regionMapFor } from '../domain/spawn-regions';
import SpawnMap from "./SpawnMap";
import { playerNameFor } from "../domain/players";
import StageArtwork from "./StageArtwork";
import { artworkPath, broadcastMap, characterMedia, portraitPath } from "./media";

export function BroadcastImage({ src, className = "", fallback }: { src: string; className?: string; fallback: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  return src && !failed ? <img className={className} src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)}/> : <>{fallback}</>;
}

export default function BroadcastBoard({ match, game, locale, seconds, transparent = false, theme = "dark", preview, motionEnabled = true, scene: sceneOverride }: {
  match: PublicMatch; game: Game; locale: Locale; seconds: number | null;
  transparent?: boolean; theme?: "dark" | "light"; preview?: BroadcastSettings; motionEnabled?: boolean; scene?: BroadcastScene;
}) {
  const b = preview ?? game.broadcast ?? defaultBroadcast();
  const requestedScene = sceneOverride ?? b.scene ?? "auto";
  const scene = requestedScene === "auto" ? game.players?.phase === "selecting" ? "lineup" : game.spawn?.phase === "selecting" ? "spawn" : game.phase === "locked" ? "lineup" : "draft" : requestedScene;
  const text = (th: string, en: string) => locale === "th" ? th : en;
  const step = game.turn ? game.plan[game.turn.stepIndex] : null;
  const map = broadcastMap(b);
  const survivorTeam = game.sides.survivor, hunterTeam = game.sides.hunter;
  const picks = (side: Side) => game.records.filter(r => r.action === "pick" && r.characterSide === side);
  const survivorPicks = picks("survivor"), hunterPicks = picks("hunter");
  const timer = seconds === null ? "—" : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const phase = game.players?.phase === "selecting" ? text("กำลังเลือกผู้เล่น", "PLAYER ASSIGNMENT") : game.spawn?.phase === "selecting" ? text("กำลังเลือกจุดเกิด", "SPAWN SELECTION") : match.status === "finished" ? text("ดราฟต์เสร็จสิ้น", "DRAFT COMPLETE") : game.phase === "locked" ? text("ล็อกเกมแล้ว", "GAME LOCKED") : game.phase === "waiting" ? text("รอเริ่มดราฟต์", "AWAITING DRAFT") : game.turn?.awaitingAdmin ? text("รอผู้ควบคุม", "REFEREE HOLD") : step ? `${match.config.teams[step.team].name} · ${step.action.toUpperCase()} ${step.characterSide.toUpperCase()}` : "—";
  const teamHeader = (id: TeamId, side: Side) => <div className={`broadcast-team ${side} ${step?.team === id ? "on-turn" : ""}`} data-team={id} data-side={side}>
    <span className="broadcast-crest"><BroadcastImage src={b.teams[id].logoPath} fallback={side === "survivor" ? <Shield/> : <Swords/>}/></span>
    <div className="broadcast-team-name"><small>TEAM {id} <i>·</i> {side === "survivor" ? "SURVIVORS" : "HUNTER"}</small><strong>{match.config.teams[id].name}</strong></div>
    {b.showScores && <div className="broadcast-score" aria-label={text("สกอร์ที่ Admin ระบุ", "Referee-entered score")}><span><small>W</small><b>{match.games.some(g => g.score) ? match.games.filter(g => g.score && g.score[id] > g.score[id === "A" ? "B" : "A"]).length : b.teams[id].wins}</b></span><span><small>D</small><b>{match.games.some(g => g.score) ? match.games.filter(g => g.score && g.score.A === g.score.B).length : b.teams[id].draws}</b></span></div>}
  </div>;
  const bans = (team: TeamId, side: Side) => {
    const plan = game.plan.filter(s => s.action === "ban" && s.team === team);
    return <div className={`broadcast-bans ${side}`}><small><Ban/>{text("แบนโดย", "BANS BY")} {match.config.teams[team].name}</small><div>{plan.length ? plan.map(s => {
      const record = game.records.find(r => r.stepId === s.id);
      const c = match.catalog.find(c => c.id === record?.characterId);
      return <div key={s.id} className={`broadcast-ban ${c ? "committed" : ""} ${step?.id === s.id ? "active" : ""}`} title={c?.name[locale] ?? (record ? text("ข้าม", "Skipped") : text("รอแบน", "Awaiting ban"))}>
        {c ? <><BroadcastImage src={portraitPath(c)} fallback={<Ban/>}/><span className="ban-slash"/><span>{c.name[locale]}</span></> : record ? <span>—</span> : <LockKeyhole/>}
      </div>;
    }) : <span className="no-bans">{text("ไม่มีแบน", "NO BANS")}</span>}</div></div>;
  };
  const slot = (side: Side, index: number) => {
    const records = side === "survivor" ? survivorPicks : hunterPicks;
    const record = records[index];
    const character = match.catalog.find(c => c.id === record?.characterId);
    const team = game.sides[side];
    const player = character && game.phase === "locked" ? playerNameFor(game, character.id) : "";
    const label = side === "hunter" ? "HUNTER" : `SURVIVOR ${index + 1}`;
    const active = step?.action === "pick" && step.characterSide === side && index === records.length;
    const override = character && b.characterArt[character.id];
    return <div className={`broadcast-slot ${side} ${character ? "locked" : "empty"} ${active ? "active" : ""}`} key={`${side}-${index}`} data-slot={`${side}-${index}`} data-team={team} data-event={record?.eventId ?? ""}>
      <span className="lineup-slot-number">{side === "survivor" ? String(index + 1).padStart(2, "0") : "H"}</span><div className="stage-light" aria-hidden="true"/><div className="stage-platform" aria-hidden="true"><span/><i/></div>
      {character ? <StageArtwork key={`${game.number}-${scene}-${record?.eventId}-${character.id}-${override || ''}`} src={override || artworkPath(character)} fallback={artworkPath(character)} name={character.name[locale]} frame={characterMedia[character.id]?.artworkFrame}/> : <div className="stage-figure"><div className="stage-empty"><span>{side === "survivor" ? <Shield/> : <Swords/>}</span><small>{record ? text("ข้าม", "SKIPPED") : active ? text("กำลังเลือก", "PICKING") : text("รอการเลือก", "AWAITING PICK")}</small></div></div>}
      <div className="stage-nameplate"><small>{label}{character && <LockKeyhole/>}</small><strong title={player || (game.phase === "locked" && character ? text("รอเลือกผู้เล่น", "AWAITING PLAYER") : label)}>{player || (game.phase === "locked" && character ? text("รอเลือกผู้เล่น", "AWAITING PLAYER") : label)}</strong><span>{character?.name[locale] ?? (record ? text("ข้ามเทิร์น", "Skipped") : "—")}</span></div>
    </div>;
  };
  return <section className={`broadcast-board theme-${theme} scene-${scene} ${transparent ? "transparent-stage" : ""} ${motionEnabled ? "" : "motion-off"}`} aria-label={text("กระดานถ่ายทอดสด", "Broadcast draft board")}>
    {!transparent && <div className="broadcast-scenery"><BroadcastImage src={b.backgroundPath || b.mapImagePath || map?.scenePath || ""} fallback={null}/></div>}
    <div className="stage-atmosphere" aria-hidden="true"><span/><i/></div>
    <div className="broadcast-masthead"><div className="broadcast-event"><strong>{b.eventName || "THE MANOR"}</strong><small>{b.roundLabel || "IDENTITY V · COMPETITIVE DRAFT"}</small></div><div className="broadcast-game">{match.config.format}<span>{text("เกม", "GAME")} {String(game.number).padStart(2, "0")} / {String(match.config.gameCount).padStart(2, "0")}</span></div></div>
    <header className="broadcast-header">{teamHeader(survivorTeam, "survivor")}<div className="lineup-round"><small>{b.roundLabel || match.config.format}</small><strong>{text("เกม", "GAME")} {String(game.number).padStart(2, "0")}</strong></div><div className={`broadcast-clock ${seconds !== null && seconds <= 10 ? "urgent" : ""}`}><small>{game.turn ? `${text("เทิร์น", "TURN")} ${game.turn.stepIndex + 1} / ${game.plan.length}` : game.players?.phase === "selecting" ? text("เลือกผู้เล่น", "ASSIGN PLAYERS") : game.spawn?.phase === "selecting" ? text("เลือกจุดเกิด", "SPAWN SELECTION") : match.status === "finished" ? text("ล็อกครบแล้ว", "DRAFT LOCKED") : text("เวลาเทิร์น", "TURN CLOCK")}</small><strong>{timer}</strong></div>{teamHeader(hunterTeam, "hunter")}</header>
    <div className="broadcast-draft-meta">{bans(survivorTeam, "survivor")}{bans(hunterTeam, "hunter")}</div>
    {scene === "spawn" ? <div className="broadcast-spawn-stage"><SpawnMap match={match} game={game} locale={locale} floor={b.spawnFloor ?? 0}/><div className="spawn-stage-status"><h2>{text("เลือกจุดเกิด", "SPAWN SELECTION")}</h2><p>{game.players?.phase === "selecting" ? text("รอยืนยันชื่อผู้เล่น", "AWAITING PLAYER ASSIGNMENT") : game.spawn?.phase === "locked" ? text("ล็อกแล้ว", "LOCKED") : text("รอทั้งสองทีมยืนยัน", "WAITING FOR BOTH TEAMS")}</p><small>{map?.name[locale]} · {game.spawn?.layout === "regions" ? `${regionMapFor(game.spawn.mapId)?.regions.length} ${text("เขต", "areas")}` : text("วางหมุดเอง", "MANUAL")}</small>{[survivorTeam, hunterTeam].map(id => <p key={id}>{match.config.teams[id].name} · {game.spawn?.lockedTeams.includes(id) ? "✓" : "…"}</p>)}</div></div> : <div className="broadcast-stage">{slot("survivor", 0)}{slot("survivor", 1)}{scene === "draft" && slot("hunter", 0)}{slot("survivor", 2)}{slot("survivor", 3)}{scene === "lineup" && slot("hunter", 0)}</div>}
    <footer className="broadcast-bottom"><div className="broadcast-map"><BroadcastImage src={b.mapImagePath || map?.scenePath || ""} fallback={<span className="map-not-set">◇</span>}/><div><small>{text("สนามแข่งขัน", "MATCH LOCATION")}</small><strong>{b.mapName || map?.name[locale] || text("ยังไม่ระบุแผนที่", "MAP NOT SET")}</strong></div></div><div className={`broadcast-status ${game.phase}`}><small>{text("สถานะการดราฟต์", "DRAFT STATUS")}</small><span key={`${game.number}-${game.turn?.stepIndex}-${game.phase}`}>{phase}</span><div className="broadcast-progress" aria-hidden="true">{game.plan.slice(0, 40).map((s, i) => <i key={s.id} className={`${game.records.some(r => r.stepId === s.id) ? "done" : ""} ${game.turn?.stepIndex === i ? "now" : ""}`}/>)}</div></div><div className="broadcast-ratio"><b>4<span> / </span>1</b><small>SURVIVE THE HUNT</small></div></footer>
  </section>;
}
