import type { CharacterMedia } from "../domain/types";

/** Frame transparent padding without modifying the publisher's image pixels. */
export default function CharacterArtwork({ src, name, frame, className = "" }: { src: string; name: string; frame?: CharacterMedia["artworkFrame"]; className?: string }) {
  return frame ? <svg className={`character-artwork ${className}`} viewBox={frame.viewBox} preserveAspectRatio="xMidYMax meet" role="img" aria-label={name}><image href={src} width={frame.width} height={frame.height}/></svg> : <img className={`character-artwork ${className}`} src={src} alt={name} draggable={false}/>;
}
