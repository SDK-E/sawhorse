import { useState } from "react";

const css = `
.image{margin:0}
.image>*:first-child{display:grid;place-items:center start;width:100%;aspect-ratio:var(--shape);object-fit:cover;border-radius:6px;background:var(--s-subtle)}
.image>p{padding:16px}
.image figcaption{margin-top:8px;font-size:var(--s-small);color:var(--s-muted)}`;

export interface ImageProps {
  src: string;
  /** What is on it. It stands in its place when it can't be loaded. */
  alt: string;
  caption?: string;
  /** Its width by its height, so that nothing moves when it comes. */
  ratio?: number;
}

/** A picture that keeps its room, and says what was on it when it doesn't come. */
export function Image({ src, alt, caption, ratio = 1.5 }: ImageProps) {
  const [gone, setGone] = useState(false);
  return (
    <figure className="image" style={{ ["--shape" as string]: ratio }}>
      {gone ? (
        <p>{alt}</p>
      ) : (
        <img src={src} alt={alt} loading="lazy" onError={() => setGone(true)} />
      )}
      {caption && <figcaption>{caption}</figcaption>}
      <style href="image" precedence="default">
        {css}
      </style>
    </figure>
  );
}
