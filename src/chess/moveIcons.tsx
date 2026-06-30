import type { JSX } from 'react';
import type { MoveTag } from './classifier';

const ICON_MAP: Record<MoveTag, string | null> = {
  brilliant: '/icons/brilliant.png',
  great: '/icons/great.png',
  excellent: '/icons/excellent.png',
  best: '/icons/best.png',
  good: '/icons/good.png',
  book: '/icons/book.png',
  inaccuracy: '/icons/inaccuracy.png',
  miss: null, // rendered via fallback below
  mistake: '/icons/mistake.png',
  blunder: '/icons/blunder.png',
  '?': null,
};

// Inline SVG fallback for tags that don't have a PNG (e.g. "miss").  This
// is a small blue circle with a "?" — the convention on chess.com for a
// "miss" (a winning move that wasn't played).  Inherits `color` from the
// surrounding cell, so it picks up the tag's accent color via CSS.
function FallbackIcon({ size }: { size: number }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ display: 'block' }}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" fill="currentColor" />
      <text
        x="12"
        y="12"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="14"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
        fill="#fff"
      >
        ?
      </text>
    </svg>
  );
}

export function TagIcon({
  tag,
  size = 18,
}: { tag: MoveTag; size?: number }): JSX.Element | null {
  const src = ICON_MAP[tag];
  if (!src) {
    if (tag === '?') return null; // genuinely unknown — render nothing
    return <FallbackIcon size={size} />;
  }
  return <img src={src} alt="" width={size} height={size} style={{ display: 'block' }} />;
}
