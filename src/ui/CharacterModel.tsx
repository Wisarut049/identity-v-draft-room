"use client";
import { useEffect, useRef, useState } from "react";
import CharacterArtwork from "./CharacterArtwork";
import type { CharacterMedia } from "../domain/types";

/** The artwork stays visible until the first successful WebGL frame. */
export default function CharacterModel({ src, artwork, name, enabled = true, interactive = false, rotationY = Math.PI, artworkFrame, motionEnabled = true }: {
  src: string | undefined; artwork: string; name: string; enabled?: boolean; interactive?: boolean; rotationY?: number | undefined; artworkFrame?: CharacterMedia["artworkFrame"]; motionEnabled?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setLoaded(false);
    if (!enabled || !src || !host.current) return;
    let cancelled = false, started = false, dispose: (() => void) | undefined;
    const target = host.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || started) return;
      started = true;
      void import("./modelRenderer").then(({ createModelRenderer }) => {
        if (cancelled) return;
        try { dispose = createModelRenderer(target, src, () => { if (!cancelled) setLoaded(true); }, () => { if (!cancelled) setLoaded(false); }, interactive, rotationY, motionEnabled); }
        catch { setLoaded(false); }
      }).catch(() => { if (!cancelled) setLoaded(false); });
    }, { rootMargin: "80px" });
    observer.observe(target);
    return () => { cancelled = true; observer.disconnect(); dispose?.(); };
  }, [src, enabled, interactive, rotationY, motionEnabled]);
  return <div className={`character-model ${loaded ? "model-ready" : ""} ${interactive ? "interactive-model" : ""}`} aria-label={name}>
    <CharacterArtwork className="model-fallback" src={artwork} name={name} frame={artworkFrame}/>
    <div className="model-canvas" ref={host}/>
  </div>;
}
