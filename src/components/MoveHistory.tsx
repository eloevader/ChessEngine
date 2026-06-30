import { memo } from 'react';
import type { LegalMove } from '../chess/GameState';
import type { ClassifiedPly, MoveTag } from '../chess/classifier';
import { TagIcon } from '../chess/moveIcons';
import type { EngineLine } from '../engine/useEngine';

interface MoveHistoryProps {
  history: string[];
  sanMoves: LegalMove[];
  currentPly: number;
  onJumpTo: (ply: number) => void;
  /** Per-ply classification (optional). When present, each move
   *  gets a colored tag dot. */
  classifications?: ClassifiedPly[];
  /** Which category tags to show in the move list. Tags not in this
   *  list are hidden (but the move text is still shown). Default all. */
  enabledCategories?: MoveTag[];
  /** Per-ply engine lines (variations). */
  linesByPly?: Map<number, EngineLine[]>;
  /** Open a variation in the main line. */
  onOpenVariation?: (ply: number, variation: string[]) => void;
  /** Per-ply eval (used in analysis mode where full classifications
   *  aren't available). Falls back when classifications don't have an
   *  entry for a ply. */
  perPlyEvals?: Map<number, { cp: number | null; mate: number | null }>;
  /** Current position eval shown as a big number at the top of the list. */
  currentEval?: { cp: number | null; mate: number | null } | null;
  /** Engine depth / status to show next to the big eval. */
  engineStatus?: { depth: number; thinking: boolean };
}

const TAG_LABEL: Record<MoveTag, string> = {
  book: 'Book',
  brilliant: 'Brilliant',
  great: 'Great',
  excellent: 'Excellent',
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  miss: 'Miss',
  mistake: 'Mistake',
  blunder: 'Blunder',
  '?': 'Analyzing\u2026',
};

function formatEval(cp: number | null, mate: number | null): string {
  if (mate !== null && Number.isFinite(mate)) {
    if (mate === 0) return 'Equal';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null || !Number.isFinite(cp)) return '';
  if (cp >= 400)  return 'White winning';
  if (cp >= 150)  return 'White better';
  if (cp >= 50)   return 'White slightly better';
  if (cp > -50)   return 'Equal';
  if (cp <= -400) return 'Black winning';
  if (cp <= -150) return 'Black better';
  return 'Black slightly better';
}

const MoveHistory_ = ({
  history,
  currentPly,
  onJumpTo,
  classifications,
  enabledCategories,
  linesByPly,
  onOpenVariation,
  perPlyEvals,
  currentEval,
  engineStatus,
}: MoveHistoryProps) => {
  const rows: { num: number; white?: string; black?: string; whiteIndex: number; blackIndex: number }[] =
    [];
  for (let i = 0; i < history.length; i += 2) {
    rows.push({
      num: i / 2 + 1,
      white: history[i],
      black: history[i + 1],
      whiteIndex: i,
      blackIndex: i + 1,
    });
  }

  const tagFor = (ply: number): MoveTag | null => {
    if (!classifications) return null;
    const c = classifications[ply - 1];
    if (!c) return null;
    if (c.classification.tag === '?') return null;
    if (enabledCategories && !enabledCategories.includes(c.classification.tag)) return null;
    return c.classification.tag;
  };

  const evalFor = (ply: number): { cp: number | null; mate: number | null } => {
    if (classifications) {
      const c = classifications[ply - 1];
      if (c && c.eval) return { cp: c.eval.cpAfter, mate: c.eval.mateAfter };
    }
    if (perPlyEvals) {
      const e = perPlyEvals.get(ply);
      if (e) return { cp: e.cp, mate: e.mate };
    }
    return { cp: null, mate: null };
  };

  const variationFor = (ply: number): string[] | null => {
    if (!linesByPly || !onOpenVariation) return null;
    const lines = linesByPly.get(ply);
    if (!lines || lines.length === 0) return null;
    const main = lines.find((l) => l.multipv === 1) ?? lines[0];
    if (!main || main.pv.length === 0) return null;
    const firstMove = main.pv[0];
    if (firstMove === history[ply]) return null;
    return main.pv;
  };

  return (
    <div className="move-history">
      {currentEval && (
        <div className={`move-list-eval-header ${currentEval.cp !== null && currentEval.cp > 0 ? 'eval-positive' : currentEval.cp !== null && currentEval.cp < 0 ? 'eval-negative' : ''}`}>
          <span className="move-list-eval-value">{formatEval(currentEval.cp, currentEval.mate)}</span>
          {engineStatus && engineStatus.thinking && (
            <span className="move-list-eval-depth">d{engineStatus.depth}…</span>
          )}
          {engineStatus && !engineStatus.thinking && engineStatus.depth > 0 && (
            <span className="move-list-eval-depth">d{engineStatus.depth}</span>
          )}
        </div>
      )}
      <div className="move-list">
        {rows.length === 0 && <div className="empty">No moves yet</div>}
        {rows.map((r) => {
          const wTag = tagFor(r.whiteIndex + 1);
          const bTag = tagFor(r.blackIndex + 1);
          const wVariation = variationFor(r.whiteIndex + 1);
          const bVariation = variationFor(r.blackIndex + 1);

          return (
            <div key={r.num} className="move-row">
              <span className="move-num">{r.num}.</span>
              <button
                className={`move-cell ${currentPly === r.whiteIndex + 1 ? 'active' : ''} ${currentPly > r.whiteIndex + 1 ? 'past' : ''}`}
                onClick={() => onJumpTo(r.whiteIndex + 1)}
                title={wTag ? `${r.white} — ${TAG_LABEL[wTag]}` : r.white}
              >
                <span className="move-text">{r.white ?? ''}</span>
              </button>
              <span className="move-icon-slot">
                {wTag && (
                  <span className={`move-icon icon-${wTag}`} title={TAG_LABEL[wTag]}>
                    <TagIcon tag={wTag} size={16} />
                  </span>
                )}
              </span>
              {wVariation && (
                <button
                  className="move-variation"
                  onClick={(e) => { e.stopPropagation(); onOpenVariation?.(r.whiteIndex + 1, wVariation); }}
                  title="View variation"
                >
                  &#9656;
                </button>
              )}
              <button
                className={`move-cell ${currentPly === r.blackIndex + 1 ? 'active' : ''} ${currentPly > r.blackIndex + 1 ? 'past' : ''}`}
                disabled={!r.black}
                onClick={() => r.black !== undefined && onJumpTo(r.blackIndex + 1)}
                title={bTag ? `${r.black} — ${TAG_LABEL[bTag]}` : r.black}
              >
                <span className="move-text">{r.black ?? ''}</span>
              </button>
              <span className="move-icon-slot">
                {bTag && (
                  <span className={`move-icon icon-${bTag}`} title={TAG_LABEL[bTag]}>
                    <TagIcon tag={bTag} size={16} />
                  </span>
                )}
              </span>
              {bVariation && (
                <button
                  className="move-variation"
                  onClick={(e) => { e.stopPropagation(); onOpenVariation?.(r.blackIndex + 1, bVariation); }}
                  title="View variation"
                >
                  &#9656;
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const MoveHistory = memo(MoveHistory_);
