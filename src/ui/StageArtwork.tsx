"use client";
import { useEffect, useState } from 'react';
import CharacterArtwork from './CharacterArtwork';
import type { CharacterMedia } from '../domain/types';

/** Wait for decoded image pixels so an uncached image cannot miss its entrance. */
export default function StageArtwork({ src, fallback, name, frame }: { src: string; fallback: string; name: string; frame?: CharacterMedia['artworkFrame'] }) {
  const [loaded, setLoaded] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setLoaded(''); setFailed(false);
    const load = async (url: string): Promise<void> => {
      const img = new Image(); img.src = url;
      await img.decode();
      if (!cancelled) setLoaded(url);
    };
    void load(src).catch(async () => {
      if (cancelled) return;
      if (src !== fallback) { try { await load(fallback); return; } catch {} }
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [src, fallback]);
  return <div className="stage-figure artwork-reveal" data-ready={!!loaded || failed}>
    {failed ? <span className="artwork-error">{name}</span> : <CharacterArtwork className="stage-character" src={loaded || src} name={name} {...(src === fallback || loaded === fallback ? { frame } : {})}/>}
  </div>;
}
