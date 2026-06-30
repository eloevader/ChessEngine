import { useCallback, useEffect, useMemo, useRef, useState, memo } from 'react';
import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactElement } from 'react';
import { BoardSquare } from './BoardSquare';
import { ArrowLayer } from './ArrowLayer';
import { FILES, RANKS } from '../chess/board';
import type { Square, Piece } from '../chess/types';
import type { MoveTag } from '../chess/classifier';
import { useSettings, ANIMATION_DURATIONS_MS } from '../settings/SettingsStore';
import { pieceImageUrl } from '../chess/pieces';
import type { Arrow, ArrowColor } from '../chess/threats';

interface BoardProps {
  board: (Piece | null)[][];
  orientation: 'w' | 'b';
  selectedSquare: Square | null;
  legalTargets: Set<Square>;
  captureTargets: Set<Square>;
  lastMove: { from: Square; to: Square } | null;
  kingInCheck: Square | null;
  animatingMove: { from: Square; to: Square; piece: Piece; isCapture: boolean; captured: Piece | null } | null;
  arrows: Arrow[];
  /** Right-click-on-square highlights (single square, no drag). */
  squareHighlights: Map<Square, ArrowColor>;
  arrowColor: ArrowColor;
  /** Pre-move indicators. Each entry is one queued pre-move.
   *  `from` is the starting square, `to` the destination. The
   *  optional `pending` flag marks the from square the user just
   *  clicked but hasn't yet chosen a destination for. */
  preMoveHighlights?: Array<{ from: Square; to: Square; pending?: boolean }> | null;
  /** Optional annotation for the move that landed on a given square.
   *  Map keyed by destination square (e.g. "e4"). */
  moveTagsByTo?: Map<Square, { tag: MoveTag; label: string }>;
  onArrowDraw: (from: Square, to: Square, color: ArrowColor) => void;
  onArrowEraseAt: (square: Square) => void;
  onSquareRightClick: (square: Square, color: ArrowColor) => void;
  /** Called when the user wants to clear their pre-move queue (e.g.
   *  by right-clicking on the board while pre-moves are queued). */
  onClearPreMoves?: () => void;
  /** Whether the user currently has pre-moves queued. When true, a
   *  right-click anywhere on the board discards the queue (and
   *  does NOT draw an arrow). */
  hasPreMoves?: boolean;
  onSquareClick: (square: Square) => void;
  onPieceDragStart: (square: Square, piece: Piece) => void;
  onDragOverSquare: (square: Square) => void;
  onDropOnSquare: (square: Square) => void;
  onDragEnd: () => void;
  onAnimationDone: () => void;
  /** Navigate one step backward in move history (e.g. wheel up). */
  onNavigateBack?: () => void;
  /** Navigate one step forward in move history (e.g. wheel down). */
  onNavigateForward?: () => void;
}

interface DisplaySquare {
  square: Square;
  fileIdx: number;
  rankIdx: number;
  piece: Piece | null;
}

interface TouchDrag {
  from: Square;
  piece: Piece;
  pointerX: number;
  pointerY: number;
  size: number;
}


function Board_(props: BoardProps) {
  const settings = useSettings();
  const {
    board,
    orientation,
    selectedSquare,
    legalTargets,
    captureTargets,
    lastMove,
    kingInCheck,
    animatingMove,
    arrows,
    squareHighlights,
    arrowColor,
    preMoveHighlights,
    moveTagsByTo,
    hasPreMoves,
    onClearPreMoves,
    onArrowDraw,
    onArrowEraseAt,
    onSquareRightClick,
    onSquareClick,
    onPieceDragStart,
    onDragOverSquare,
    onDropOnSquare,
    onDragEnd,
    onAnimationDone,
    onNavigateBack,
    onNavigateForward,
  } = props;

  const files = useMemo(
    () => (orientation === 'w' ? [...FILES] : [...FILES].reverse()),
    [orientation],
  );
  const ranks = useMemo(
    () => (orientation === 'w' ? [...RANKS].reverse() : [...RANKS]),
    [orientation],
  );

  const displaySquares = useMemo<DisplaySquare[]>(() => {
    const out: DisplaySquare[] = [];
    for (const r of ranks) {
      for (const f of files) {
        const fileIdx = FILES.indexOf(f as (typeof FILES)[number]);
        const rankIdx = parseInt(r, 10) - 1;
        const row = 7 - rankIdx;
        const col = fileIdx;
        const piece = board[row]?.[col] ?? null;
        out.push({ square: (f + r) as Square, fileIdx, rankIdx, piece });
      }
    }
    return out;
  }, [board, files, ranks]);

  const showOutside = settings.coordDisplay === 'outside' || settings.coordDisplay === 'all';

  // -------- Right-click arrow drawing (chess.com style) --------
  // `arrowDraft` holds the current drag-in-progress (only set while the
  // user is interacting with the right mouse button). We also keep a ref
  // so the document-level mousemove / mouseup listeners — which are
  // attached exactly once when the draft starts — can read the latest
  // draft value without re-binding on every render. That avoids a tight
  // add/remove loop and lost events when the user drags fast.
  const [arrowDraft, setArrowDraft] = useState<
    { from: Square; pointerX: number; pointerY: number } | null
  >(null);
  const arrowDraftRef = useRef<{ from: Square; pointerX: number; pointerY: number } | null>(null);
  arrowDraftRef.current = arrowDraft;

  // Latest callbacks in refs so the document listeners (attached once)
  // can always reach the current handlers without re-binding.
  const arrowColorRef = useRef(arrowColor);
  arrowColorRef.current = arrowColor;
  const onArrowDrawRef = useRef(onArrowDraw);
  onArrowDrawRef.current = onArrowDraw;
  const onArrowEraseAtRef = useRef(onArrowEraseAt);
  onArrowEraseAtRef.current = onArrowEraseAt;
  const onSquareRightClickRef = useRef(onSquareRightClick);
  onSquareRightClickRef.current = onSquareRightClick;

  /** Find the square under a viewport (clientX, clientY).  Uses
   *  `elementsFromPoint` (not `elementFromPoint`) so we can walk past
   *  the SquareHighlights / ArrowLayer SVG overlays that sit above
   *  the BoardSquares.  We skip <svg> elements entirely (they have no
   *  `data-square` ancestor) and pick the first ancestor with
   *  `data-square` from the remaining stack.  Without the explicit
   *  SVG-skip the topmost SVG would always win the lookup and the
   *  click would never reach a square. */
  const squareAtClientPoint = useCallback((clientX: number, clientY: number): Square | null => {
    const elements = document.elementsFromPoint(clientX, clientY);
    for (const el of elements) {
      if (el.tagName === 'svg') continue; // skip our overlay layers
      const sq = (el as HTMLElement).closest('[data-square]') as HTMLElement | null;
      if (sq) return sq.dataset.square as Square;
    }
    return null;
  }, []);

  // Track right-button mouse globally while a drag is in progress.
  //
  // Behavior (chess.com style):
  //   - Right-DRAG from square A to square B (any motion) → draw an
  //     arrow A→B in the currently selected color.
  //   - Right-CLICK (no movement) on a square → fill that square with
  //     the currently selected color (toggle if same color+square).
  //
  // Implementation: listeners are attached SYNCHRONOUSLY in
  // `handleSquareRightDown` (not via useEffect), so a fast mousedown →
  // mouseup can never lose the drag — there is no "effect hasn't run
  // yet" window.
  // Right-click is treated as a "color this cell" click UNLESS the
  // user is clearly dragging to draw an arrow.  Two gates guard against
  // misclassifying natural hand jitter as a drag:
  //
  //   1. A quick right-click (mousedown → mouseup in < 300 ms) is
  //      ALWAYS a click, regardless of how much the mouse moved.
  //      This is the dominant case — even a trackpad user can't move
  //      much in 300 ms, and it stops trackpad-jitter false positives
  //      cold.
  //
  //   2. If the release is slower, the mouse must have moved at least
  //      20 px from the mousedown point AND landed on a DIFFERENT
  //      square.  20 px is small enough that a deliberate drag still
  //      works, but large enough that release-in-place (most clicks)
  //      never trips it.
  //
  // We also don't render the preview arrow at mousedown — only after
  // the mouse has actually moved past the threshold.  Otherwise the
  // user sees a "ghost" arrow every time they right-click, which made
  // it look like arrows were being drawn on plain clicks.
  const DRAG_THRESHOLD_PX = 20;
  const QUICK_CLICK_MS = 300;
  const handleSquareRightDown = useCallback(
    (square: Square, e: ReactMouseEvent) => {
      if (e.button !== 2) return;
      e.preventDefault();
      e.stopPropagation();
      // If the user has pre-moves queued, any right-click discards
      // them. Skip arrow drawing for this click.
      if (hasPreMoves && onClearPreMoves) {
        onClearPreMoves();
        return;
      }
      const startX = e.clientX;
      const startY = e.clientY;
      const fromSq = square;
      const startTime = performance.now();
      let dragged = false;
      let cancelled = false;

      // Do NOT seed arrowDraft here.  Seeding it on mousedown caused
      // the ArrowLayer to render a "ghost" preview on every plain
      // right-click.  We only set arrowDraft once the mouse has
      // actually moved past the drag threshold (see onMove).

      const finalize = (clientX: number, clientY: number) => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        document.removeEventListener('contextmenu', onContext);
        if (cancelled) {
          setArrowDraft(null);
          arrowDraftRef.current = null;
          return;
        }
        const target = squareAtClientPoint(clientX, clientY);
        const elapsed = performance.now() - startTime;
        const isQuickClick = elapsed < QUICK_CLICK_MS;
        if (dragged && !isQuickClick) {
          // Real drag: draw an arrow if the user released over a
          // DIFFERENT square.  Same-square release after a slow drag
          // is still a click (don't draw an arrow to the same square).
          if (target && target !== fromSq) {
            onArrowDrawRef.current(fromSq, target, arrowColorRef.current);
          } else if (target) {
            onSquareRightClickRef.current(target, arrowColorRef.current);
          }
        } else {
          // Quick click OR slow no-movement release → color the cell.
          if (target) {
            onSquareRightClickRef.current(target, arrowColorRef.current);
          }
        }
        setArrowDraft(null);
        arrowDraftRef.current = null;
      };
      const onMove = (ev: MouseEvent) => {
        if (ev.buttons !== 2) {
          cancelled = true;
          finalize(ev.clientX, ev.clientY);
          return;
        }
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
          dragged = true;
          // Only NOW show the preview arrow — past the threshold means
          // the user is clearly dragging, so the ghost arrow is
          // expected, not confusing.
          const next = { from: fromSq, pointerX: ev.clientX, pointerY: ev.clientY };
          arrowDraftRef.current = next;
          setArrowDraft(next);
        }
      };
      const onUp = (ev: MouseEvent) => finalize(ev.clientX, ev.clientY);
      const onContext = (ev: MouseEvent) => ev.preventDefault();

      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      document.addEventListener('contextmenu', onContext);
    },
    [squareAtClientPoint, hasPreMoves, onClearPreMoves],
  );

  // -------- Touch drag (mobile) --------
  // HTML5 drag-and-drop does not work on touch devices, so we implement
  // touch-driven dragging ourselves: a long-press starts a drag, then
  // touchmove on the document tracks the finger and a ghost piece follows.
  const [touchDrag, setTouchDrag] = useState<TouchDrag | null>(null);
  const touchDragRef = useRef<TouchDrag | null>(null);
  touchDragRef.current = touchDrag;
  const boardElRef = useRef<HTMLDivElement | null>(null);

  const endTouchDrag = useCallback(
    (dropSquare: Square | null) => {
      const drag = touchDragRef.current;
      touchDragRef.current = null;
      setTouchDrag(null);
      if (drag) {
        if (dropSquare) onDropOnSquare(dropSquare);
        else onDragEnd();
      }
    },
    [onDropOnSquare, onDragEnd],
  );

  // Find the board square whose [data-square] element contains the given point.
  const squareAtPoint = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
      if (!el) return null;
      const squareEl = el.closest('[data-square]') as HTMLElement | null;
      return (squareEl?.dataset.square as Square | undefined) ?? null;
    },
    [],
  );

  // Document-level touchmove/touchend listeners, attached only while dragging.
  useEffect(() => {
    if (!touchDrag) return;
    const onMove = (e: TouchEvent) => {
      // Cancel if a second finger goes down (pinch / multi-touch)
      if (e.touches.length !== 1) {
        endTouchDrag(null);
        return;
      }
      const t = e.touches[0];
      const drag = touchDragRef.current;
      if (!drag) return;
      // Convert viewport coordinates to board-local coordinates.
      const boardEl = boardElRef.current;
      const rect = boardEl?.getBoundingClientRect();
      const localX = rect ? t.clientX - rect.left : t.clientX;
      const localY = rect ? t.clientY - rect.top : t.clientY;
      setTouchDrag({ ...drag, pointerX: localX, pointerY: localY });
      e.preventDefault();
      const sq = squareAtPoint(t.clientX, t.clientY);
      if (sq) onDragOverSquare(sq);
    };
    const onEnd = (e: TouchEvent) => {
      // Use the last known touch position; if no changedTouches, fall back
      // to the current drag pointer position.
      const last = e.changedTouches[0];
      const drag = touchDragRef.current;
      const x = last?.clientX ?? drag?.pointerX ?? 0;
      const y = last?.clientY ?? drag?.pointerY ?? 0;
      const sq = squareAtPoint(x, y);
      endTouchDrag(sq);
    };
    const onCancel = () => endTouchDrag(null);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onCancel);
    return () => {
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onCancel);
    };
  }, [touchDrag, endTouchDrag, onDragOverSquare, squareAtPoint]);

  const onPieceTouchStart = useCallback(
    (square: Square, piece: Piece, e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const boardEl = boardElRef.current;
      const rect = boardEl?.getBoundingClientRect();
      const size = boardEl ? boardEl.getBoundingClientRect().width / 8 : 40;
      onPieceDragStart(square, piece);
      touchDragRef.current = {
        from: square,
        piece,
        pointerX: rect ? t.clientX - rect.left : t.clientX,
        pointerY: rect ? t.clientY - rect.top : t.clientY,
        size,
      };
      setTouchDrag(touchDragRef.current);
    },
    [onPieceDragStart],
  );

  const onPieceTouchMove = useCallback(
    (_square: Square, _e: React.TouchEvent) => {},
    [],
  );

  const onPieceTouchEnd = useCallback(() => {}, []);

  // Suppress click after a touch drag completes so the square doesn't
  // immediately get re-selected by the synthetic click event.
  useEffect(() => {
    if (!touchDrag) return;
    const swallow = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    // The browser fires a click ~300ms after touchend; capture it once.
    const t = window.setTimeout(() => {
      document.addEventListener('click', swallow, { capture: true, once: true });
    }, 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [touchDrag]);

  return (
    <div
      className="board-frame"
      onWheel={(e) => {
        if (e.deltaY < 0) onNavigateBack?.();
        else if (e.deltaY > 0) onNavigateForward?.();
      }}
    >
      <div className="coord-box">
        <div className="coord-corner coord-corner-tl" />
        <div className="coord-edge coord-top">
          {showOutside && <div className="files-row">{files.map((f) => (
            <span key={f} className="coord file-coord">{f}</span>
          ))}</div>}
        </div>
        <div className="coord-corner coord-corner-tr" />
        <div className="coord-edge coord-left">
          {showOutside && <div className="ranks-col">{ranks.map((r) => (
            <span key={r} className="coord rank-coord">{r}</span>
          ))}</div>}
        </div>
        <div
          className="board"
          ref={boardElRef}
          style={{ '--board-anim-ms': `${ANIMATION_DURATIONS_MS[settings.animationSpeed]}ms` } as CSSProperties}
          onContextMenu={(e) => e.preventDefault()}
        >
          {displaySquares.map(({ square, piece }) => (
            <BoardSquare
              key={square}
              square={square}
              piece={piece}
              isSelected={selectedSquare === square}
              isLegalTarget={legalTargets.has(square)}
              isCaptureTarget={captureTargets.has(square)}
              isLastMoveFrom={lastMove?.from === square}
              isLastMoveTo={lastMove?.to === square}
              isCheck={kingInCheck === square}
              isPreMoveFrom={
                preMoveHighlights?.some(
                  (p) => !p.pending && p.from === square,
                ) ?? false
              }
              isPreMoveTo={
                preMoveHighlights?.some(
                  (p) => !p.pending && p.from !== p.to && p.to === square,
                ) ?? false
              }
              rightClickColor={squareHighlights.get(square) ?? null}
              moveTag={moveTagsByTo?.get(square) ?? null}
              coordDisplay={settings.coordDisplay}
              onSquareClick={onSquareClick}
              onSquareRightDown={handleSquareRightDown}
              onPieceDragStart={onPieceDragStart}
              onDragOverSquare={onDragOverSquare}
              onDropOnSquare={onDropOnSquare}
              onDragEnd={onDragEnd}
              onPieceTouchStart={onPieceTouchStart}
              onPieceTouchMove={onPieceTouchMove}
              onPieceTouchEnd={onPieceTouchEnd}
            />
          ))}
          {animatingMove && <AnimatedPiece anim={animatingMove} onDone={onAnimationDone} />}
          <ArrowLayer
            arrows={arrows}
            orientation={orientation}
            preview={
              arrowDraft
                ? {
                    from: arrowDraft.from,
                    toX: arrowDraft.pointerX,
                    toY: arrowDraft.pointerY,
                    color: arrowColor,
                  }
                : null
            }
          />
          {preMoveHighlights && preMoveHighlights.length > 0 && (
            <PreMoveArrow
              highlights={preMoveHighlights}
              orientation={orientation}
            />
          )}
          {touchDrag && (
            <div
              className="touch-ghost"
              aria-hidden="true"
              style={{
                width: touchDrag.size,
                height: touchDrag.size,
                transform: `translate3d(${touchDrag.pointerX - touchDrag.size / 2}px, ${touchDrag.pointerY - touchDrag.size / 2}px, 0)`,
              }}
            >
              <img
                src={pieceImageUrl(settings.pieceSet, touchDrag.piece.color, touchDrag.piece.type)}
                alt=""
                draggable={false}
              />
            </div>
          )}
        </div>
        <div className="coord-edge coord-right">
          {showOutside && <div className="ranks-col">{ranks.map((r) => (
            <span key={r} className="coord rank-coord">{r}</span>
          ))}</div>}
        </div>
        <div className="coord-corner coord-corner-bl" />
        <div className="coord-edge coord-bottom">
          {showOutside && <div className="files-row">{files.map((f) => (
            <span key={f} className="coord file-coord">{f}</span>
          ))}</div>}
        </div>
        <div className="coord-corner coord-corner-br" />
      </div>
    </div>
  );
}

interface AnimatedPieceProps {
  anim: { from: Square; to: Square; piece: Piece; isCapture: boolean; captured: Piece | null };
  onDone: () => void;
}

function AnimatedPiece({ anim, onDone }: AnimatedPieceProps) {
  const settings = useSettings();
  const duration = ANIMATION_DURATIONS_MS[settings.animationSpeed];
  const [geom, setGeom] = useState<{ fromX: number; fromY: number; dx: number; dy: number; size: number } | null>(null);
  // Keep the latest onDone in a ref so the timer effect below doesn't
  // re-run (and reset the timer) every time the parent re-renders with
  // a new inline `onDone` function. Without this, `onAnimationDone` is
  // never called and the user is stuck in the "animating" state, which
  // blocks subsequent moves in computer mode.
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const board = document.querySelector('.board') as HTMLDivElement | null;
    if (!board) return;
    const rect = board.getBoundingClientRect();
    const sq = (s: Square) => {
      const el = board.querySelector(`[data-square="${s}"]`) as HTMLElement | null;
      return el ? el.getBoundingClientRect() : null;
    };
    const from = sq(anim.from);
    const to = sq(anim.to);
    if (!from || !to) {
      onDoneRef.current();
      return;
    }
    const fromX = from.left - rect.left;
    const fromY = from.top - rect.top;
    const dx = to.left - from.left;
    const dy = to.top - from.top;
    setGeom({ fromX, fromY, dx, dy, size: from.width });
  }, [anim]);

  useEffect(() => {
    if (!geom) return;
    const t = setTimeout(() => onDoneRef.current(), duration + 20);
    return () => clearTimeout(t);
  }, [geom, duration]);

  if (!geom) return null;

  const wrapperStyle: CSSProperties = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: geom.size,
    height: geom.size,
    transform: `translate(${geom.fromX}px, ${geom.fromY}px)`,
    pointerEvents: 'none',
    zIndex: 5,
  };

  const innerStyle: CSSProperties = {
    width: '100%',
    height: '100%',
    display: 'block',
    pointerEvents: 'none',
    animationDuration: `${duration}ms`,
    animationFillMode: 'forwards',
    animationTimingFunction: 'cubic-bezier(0.4, 0.0, 0.2, 1)',
    animationName: settings.animationStyle === 'arc' ? 'piece-arc' : 'piece-slide',
    ['--dx' as string]: `${geom.dx}px`,
    ['--dy' as string]: `${geom.dy}px`,
    ['--arc-lift' as string]: settings.animationSpeed === 'arcade' ? '60px' : '24px',
  };

  return (
    <div style={wrapperStyle}>
      <img
        src={pieceImageUrl(settings.pieceSet, anim.piece.color, anim.piece.type)}
        alt=""
        style={innerStyle}
        draggable={false}
      />
    </div>
  );
}

export const Board = memo(Board_);

/** Renders the pre-move indicators. The from/to squares already
 *  get their colored cell highlights from BoardSquare's
 *  isPreMoveFrom / isPreMoveTo props. We previously drew a dashed
 *  arrow here, but the user wants NO arrow — just the cell tints.
 *  This component is kept as a no-op so the call site is unchanged. */
function PreMoveArrow(_: {
  highlights: Array<{ from: Square; to: Square; pending?: boolean }>;
  orientation: 'w' | 'b';
}) {
  return null;
}

