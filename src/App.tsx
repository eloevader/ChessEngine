import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Board } from './components/Board';
import { MoveHistory } from './components/MoveHistory';
// ThreatsPanel is rendered conditionally below when we add per-side
// threats back. Removed for now to silence unused-var warnings.
import { PromotionDialog } from './components/PromotionDialog';
import { SettingsPanel } from './components/SettingsPanel';
import { CapturedRow } from './components/CapturedPieces';
import { EvalBar } from './components/EvalBar';
import { ClockDisplay } from './components/ClockDisplay';
import { NewGameDialog } from './components/NewGameDialog';
import { ImportDialog } from './components/ImportDialog';
import { ExportDialog } from './components/ExportDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GameHistory } from './components/GameHistory';
import { GameState, type LegalMove } from './chess/GameState';
import type { Piece, Square } from './chess/types';
import {
  useSettings,
  ANIMATION_DURATIONS_MS,
  setCommittedSettings,
} from './settings/SettingsStore';
import type {
  GameMode,
  PlayerSide,
  EngineLevel,
} from './settings/SettingsStore';
import { useSound } from './settings/SoundManager';
import { getTheme, themeToCss } from './chess/themes';
import { useEngine } from './engine/useEngine';
import { useChessClock } from './chess/ChessClock';
import { useLiveAttacks, type Arrow, type ArrowColor } from './chess/threats';
import { useMoveClassification } from './chess/useMoveClassification';
import type { MoveTag } from './chess/classifier';
import { APP_VERSION } from './version';
import { getStoredToken, fetchLichessProfile } from './api/lichessAuth';
import { createAiChallenge, createChallenge, makeBoardMove, resignGame } from './api/lichessClient';
import { streamGameEvents } from './api/lichessBoard';
import type { LichessGameFull, GameStateEvent } from './types/lichess';
import './App.css';

// ---------------- Types ----------------

type PendingPromotion = {
  from: Square;
  to: Square;
  color: 'w' | 'b';
} | null;

type AnimatingMove = {
  from: Square;
  to: Square;
  piece: Piece;
  isCapture: boolean;
  captured: Piece | null;
} | null;

interface GameConfig {
  mode: GameMode;
  level?: EngineLevel;
  side?: PlayerSide;
  opponent?: string;
  timeMin: number;
  timeSec: number;
  increment: number;
}

type GameEndReason =
  | { kind: 'resign'; side: 'w' | 'b' }
  | { kind: 'draw' }
  | null;

// ---------------- Pure helpers ----------------

const game = new GameState();
const INITIAL_FEN = game.fen();

function buildBoard(fen: string): (Piece | null)[][] {
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  const board: (Piece | null)[][] = [];
  for (const row of rows) {
    const boardRow: (Piece | null)[] = [];
    for (const ch of row) {
      if (/[1-8]/.test(ch)) {
        const empty = parseInt(ch, 10);
        for (let i = 0; i < empty; i++) boardRow.push(null);
      } else {
        const color: 'w' | 'b' = ch === ch.toUpperCase() ? 'w' : 'b';
        const type = ch.toLowerCase() as Piece['type'];
        boardRow.push({ type, color });
      }
    }
    board.push(boardRow);
  }
  return board;
}

function findKingSquare(fen: string, color: 'w' | 'b'): Square | null {
  const board = buildBoard(fen);
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return (String.fromCharCode(97 + c) + (8 - r)) as Square;
      }
    }
  }
  return null;
}

function isPlayMode(mode: GameMode): boolean {
  return mode === 'local' || mode === 'computer' || mode === 'online';
}

function pickEngineSide(playerSide: PlayerSide): 'w' | 'b' {
  if (playerSide === 'w') return 'b';
  if (playerSide === 'b') return 'w';
  return Math.random() < 0.5 ? 'w' : 'b';
}

// ---------------- App ----------------

function App() {
  const settings = useSettings();
  const { emit } = useSound();
  const engine = useEngine();
  const clock = useChessClock();
  // Destructure the bits of the engine we use inside effects so each dep is a
  // stable primitive/callback rather than the whole (memoized) engine object.
  const { requestEval: engineRequestEval, stop: engineStop, bestMove: engineBestMove, clearBestMove: engineClearBestMove, evalVersion: engineEvalVersion } = engine;

  // Per-ply eval history for analysis mode. As the user plays, we record
  // the engine's eval for each ply so the move list can display them.
  const analysisEvalsRef = useRef(new Map<number, { cp: number | null; mate: number | null; bestMove: string | null }>());
  const [, forceRender] = useState(0);

  // -------- Local UI state --------
  const [fen, setFen] = useState(game.fen());
  const [selected, setSelected] = useState<Square | null>(null);
  const [legalTargets, setLegalTargets] = useState<Set<Square>>(new Set());
  const [captureTargets, setCaptureTargets] = useState<Set<Square>>(new Set());
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [orientation, setOrientation] = useState<'w' | 'b'>('w');
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion>(null);
  const [animatingMove, setAnimatingMove] = useState<AnimatingMove>(null);
  const [settingsOpen, setSettingsOpen] = useState(settings.showSettingsOnStart);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [newGameOpen, setNewGameOpen] = useState(false);
  /** True when the user has expanded the board to fill the
   *  viewport (chess.com / Lichess "fullscreen board" mode). The
   *  side panel is hidden in this mode; the user can click an exit
   *  button (or press Esc) to return. */
  const [boardFullscreen, setBoardFullscreen] = useState(false);
  const [captures, setCaptures] = useState<{ white: Piece[]; black: Piece[] }>({
    white: [],
    black: [],
  });
  const [viewPly, setViewPly] = useState(0);
  const [fullHistory, setFullHistory] = useState<string[]>([]);
  const [engineSide, setEngineSide] = useState<'w' | 'b' | null>(null);
  const [clockEnabled, setClockEnabled] = useState(false);
  const [gameEndReason, setGameEndReason] = useState<GameEndReason>(null);
  const [drawOffer, setDrawOffer] = useState<'w' | 'b' | null>(null);
  /** True after the user clicks "Review" on the post-game prompt. */
  const [reviewing, setReviewing] = useState(false);
  /** User-drawn arrows on the board (chess.com style). */
  const [arrows, setArrows] = useState<Arrow[]>([]);
  /** Single-square color highlights (right-click without drag). */
  const [squareHighlights, setSquareHighlights] = useState<Map<Square, ArrowColor>>(
    new Map(),
  );
  /** Currently selected arrow color for the next right-click drag. */
  const [arrowColor, setArrowColor] = useState<ArrowColor>('green');
/** Lichess import dialog open/closed. */
const [lichessOpen, setLichessOpen] = useState(false);
/** Export dialog open/closed. */
const [exportOpen, setExportOpen] = useState(false);
/** Game history dialog open/closed. */
const [historyOpen, setHistoryOpen] = useState(false);
  /** Last imported Lichess game's headers (for display). */
  const [lichessHeaders, setLichessHeaders] = useState<Record<string, string> | null>(null);
  /** Snapshot of the game's actual move history taken when the user
   *  enters review mode.  We need this to tell "playing through the
   *  game" apart from "deviating from the game" — the live
   *  `fullHistory` gets mutated the moment the user makes any move,
   *  so we can't compare the new move against it. */
  const [reviewOriginalHistory, setReviewOriginalHistory] = useState<string[]>([]);
  /** When the user is in review mode and makes a move that's NOT the
   *  next move of the original game, we drop them into a temporary
   *  "analysis from review" state.  This holds the ply they were on
   *  when they deviated, so the "Back to Review" button can return
   *  them there.  null when they're playing through the review as
   *  intended. */
  const [analysisFromReviewPly, setAnalysisFromReviewPly] = useState<number | null>(null);
  /** Queue of pre-moves (vs-computer mode only). Each move is played
   *  in order as soon as it becomes the human's turn. The user can
   *  queue several moves ahead during the engine's thinking time —
   *  like chess.com / Lichess, each pre-move costs 0.1s off the
   *  human's clock (only when a clock is enabled). */
  const [preMoveQueue, setPreMoveQueue] = useState<
    Array<{ from: Square; to: Square; promotion?: 'q' | 'r' | 'b' | 'n' }>
  >([]);
  /** The pre-move the user is currently composing (incomplete —
   *  from and to are the same square, waiting for a destination). */
  const [pendingPreMoveFrom, setPendingPreMoveFrom] = useState<Square | null>(
    null,
  );
  const preMove = preMoveQueue[0] ?? null;
  const preMovesEnabled = settings.gameMode === 'computer';
  // Number of pre-moves that have already been queued (excluding the
  // pending one being composed). We display this in the status bar.
  const queuedCount = preMoveQueue.length;

  // -------- Online game state --------
  const [onlineGameId, setOnlineGameId] = useState<string | null>(null);
  const [onlineOpponentName, setOnlineOpponentName] = useState<string | null>(null);
  const onlineTimeConfigRef = useRef<{ limit: number; increment: number }>({ limit: 0, increment: 0 });
  const onlineAbortRef = useRef<AbortController | null>(null);
  const onlineGameIdRef = useRef<string | null>(null);
  // Keep ref in sync with state.
  onlineGameIdRef.current = onlineGameId;

  // -------- Derived state --------
  const snapshot = game.snapshot();
  // Whether we're in a mode where the human is actually playing
  // (vs Local or vs Computer) and the game is still in progress.
  // Used to gate in-app and browser-level "leave / clobber" prompts.
  const isLivePlay = settings.gameMode === 'local' || settings.gameMode === 'computer' || settings.gameMode === 'online';
  // Live attack tracker. Per the spec: ONLY the piece that just moved is
  // considered, and only enemy pieces on the attacked squares produce
  // arrows. White's attack on Black → blue; Black's attack on White → red.
  // If a target also attacks the moved piece back, both arrows are drawn
  // (curved, fanning apart).
  const showThreatsNow =
    settings.showThreats &&
    (settings.gameMode === 'analysis' || reviewing);
  // The side that just moved is the opposite of the side to move now.
  const lastMoverColor: 'w' | 'b' | null = lastMove
    ? (snapshot.turn === 'w' ? 'b' : 'w')
    : null;
  const liveAttacks = useLiveAttacks(
    fen,
    showThreatsNow,
    lastMove?.to ?? null,
    settings.threatScope,
    lastMoverColor,
  );
  const threatArrows: Arrow[] = liveAttacks.arrows;
  const board = useMemo(() => buildBoard(fen), [fen]);

  // Move classification: only enabled in analysis / review. In live
  // play (local or computer) we don't run the classifier so the
  // engine doesn't have to evaluate historical positions.
  // Uses combined depth 18 + movetime: stop at whichever hits first.
  // 1000ms gives deeper hunches than 200ms and keeps total review ~50-60s.
  const movetime = 1000;
  const depth = 22;

  const moveClassifications = useMoveClassification({
    history: fullHistory,
    viewPly,
    enabled: reviewing,
    lineCount: settings.showAnalysisLines ? settings.analysisLineCount : 1,
    movetime,
    depth,
  });

  // Auto-start review when entering review mode
  const startReviewRef = useRef(moveClassifications.startReview);
  startReviewRef.current = moveClassifications.startReview;
  const cancelReviewRef = useRef(moveClassifications.cancelReview);
  cancelReviewRef.current = moveClassifications.cancelReview;
  useEffect(() => {
    if (reviewing) {
      startReviewRef.current();
    }
    return () => {
      cancelReviewRef.current();
    };
  }, [reviewing]);
  // Convert the engine's top-N principal variations at the current
  // viewPly into arrows drawn on the board. Each PV is a list of
  // moves in UCI (e2e4, e7e5, ...) — we turn them into (from→to)
  // arrows. The best line uses blue (chess.com-style), 2nd is
  // yellow, 3rd is red.
  const analysisArrows = useMemo<Arrow[]>(() => {
    if (!settings.showAnalysisLines) return [];
    const lines = reviewing
      ? (moveClassifications.linesByPly.get(viewPly) ?? [])
      : engine.allLines;
    const colors: ArrowColor[] = ['blue', 'yellow', 'red'];
    const out: Arrow[] = [];
    for (let i = 0; i < Math.min(lines.length, settings.analysisLineCount); i++) {
      const line = lines[i];
      const uci = line.pv;
      for (let j = 0; j < uci.length - 1; j += 1) {
        const move = uci[j];
        if (move.length < 4) continue;
        const from = move.slice(0, 2) as Square;
        const to = move.slice(2, 4) as Square;
        out.push({
          from,
          to,
          color: colors[i] ?? 'white',
          weight: i === 0 ? 'thick' : 'normal',
          auto: true,
        });
      }
    }
    return out;
  }, [
    reviewing,
    engine.allLines,
    moveClassifications.linesByPly,
    viewPly,
    settings.showAnalysisLines,
    settings.analysisLineCount,
  ]);

  const allArrows = useMemo(
    () => [...threatArrows, ...arrows, ...analysisArrows],
    [threatArrows, arrows, analysisArrows],
  );

  // Per-square map of move annotations for the move the user is
  // currently viewing. Keyed by the move's destination square (the
  // piece's NEW position — chess.com style).
  const moveTagsByTo = useMemo(() => {
    const out = new Map<Square, { tag: MoveTag; label: string }>();
    if (viewPly <= 0) return out;
    if (viewPly > fullHistory.length) return out;
    const c = moveClassifications.classifications[viewPly - 1];
    if (!c) return out;
    if (c.classification.tag === '?') return out;
    // We need the destination square. The lastMove in App state
    // tracks the most recent move, but if the user has navigated
    // back, lastMove still reflects the latest played move (not
    // the move at viewPly). We need to look up the SAN → UCI
    // conversion via the GameState, or maintain a per-ply map.
    // We can derive it from the game history: replay the moves up
    // to viewPly and find the last one's destination.
    const g = new GameState();
    let lastTo: Square | null = null;
    for (let i = 0; i < viewPly; i++) {
      const r = g.moveSan(fullHistory[i]);
      if (r) lastTo = r.to as Square;
    }
    if (lastTo) {
      out.set(lastTo, {
        tag: c.classification.tag,
        label: c.classification.description,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewPly, fullHistory, moveClassifications.classifications]);

  // Pre-built array of `{ san }` for MoveHistory. Computed here
  // (outside the side-panel JSX) so the useMemo always runs every
  // render — conditionally placing hooks inside JSX is a React error
  // (#300) when the component can mount/unmount based on flags
  // like `boardFullscreen`.
  const moveHistorySANS = useMemo(
    () => fullHistory.map((san) => ({ san } as LegalMove)),
    [fullHistory],
  );
  const kingInCheck = useMemo(
    () => (snapshot.inCheck ? findKingSquare(fen, snapshot.turn) : null),
    [fen, snapshot.inCheck, snapshot.turn],
  );

  // -------- Theme --------
  const theme = getTheme(settings.boardThemeId);
  const effectiveLight = settings.customLight ?? theme.light;
  const effectiveDark = settings.customDark ?? theme.dark;
  useEffect(() => {
    const css = themeToCss(theme);
    css['--light-sq'] = effectiveLight;
    css['--dark-sq'] = effectiveDark;
    css['--last-move-sq'] = settings.lastMoveColor;
    css['--pre-move-sq'] = settings.preMoveColor;
    const root = document.documentElement;
    for (const [k, v] of Object.entries(css)) root.style.setProperty(k, v);
  }, [theme, effectiveLight, effectiveDark, settings.lastMoveColor, settings.preMoveColor]);

  // -------- Move execution --------
  // tryMove is a stable callback — internal closures that depend
  // on `clock`, `engine`, `game`, etc. read from refs so the
  // callback identity doesn't change on every render (which
  // would cascade and trigger React error #185 — infinite render).
  const gameRef = useRef(game);
  gameRef.current = game;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const reviewingRef = useRef(reviewing);
  reviewingRef.current = reviewing;
  const fullHistoryRef = useRef(fullHistory);
  fullHistoryRef.current = fullHistory;
  const viewPlyRef = useRef(viewPly);
  viewPlyRef.current = viewPly;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const gameEndReasonRef = useRef(gameEndReason);
  gameEndReasonRef.current = gameEndReason;
  const clockEnabledRef = useRef(clockEnabled);
  clockEnabledRef.current = clockEnabled;
  const clockSwitchToRef = useRef(clock.switchTo);
  clockSwitchToRef.current = clock.switchTo;
  const clockAddIncrementRef = useRef(clock.addIncrement);
  clockAddIncrementRef.current = clock.addIncrement;
  const emitRef = useRef(emit);
  emitRef.current = emit;

  const tryMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') => {
      const g = gameRef.current;
      const piece = g.pieceAt(from);
      if (!piece) return null;
      // In live game modes (computer, online, local-vs-friend), don't let
      // the user make a move from a mid-game position they've navigated
      // to. They need to jump back to the latest ply first.  Analysis
      // and review modes intentionally allow mid-game moves.
      const gm = settingsRef.current.gameMode;
      if ((gm === 'computer' || gm === 'online' || gm === 'local') &&
          viewPlyRef.current < fullHistoryRef.current.length) {
        return null;
      }
      // If we're in review mode and the user makes a move from a
      // mid-game position, exit review and resume the game
      // (chess.com-style "Return to game from this move").
      if (reviewingRef.current && (snapshotRef.current.isGameOver || gameEndReasonRef.current)) {
        setReviewing(false);
        const replay = fullHistoryRef.current.slice(0, viewPlyRef.current);
        g.reset();
        for (const san of replay) {
          try {
            g.moveSan(san);
          } catch {
            break;
          }
        }
      }
      const result = g.move(from, to, promotion);
      if (!result) {
        emitRef.current({ type: 'illegal' });
        return null;
      }
      const captured = result.captured
        ? ({ color: result.color === 'w' ? 'b' : 'w', type: result.captured } as Piece)
        : null;
      const anim: AnimatingMove = {
        from: result.from as Square,
        to: result.to as Square,
        piece,
        isCapture: result.isCapture,
        captured,
      };
      setLastMove({ from: result.from as Square, to: result.to as Square });
      setAnimatingMove(anim);
      setFen(g.fen());
      // If the user is in review mode and the move they just made
      // does NOT match the next move of the actual game, they have
      // deviated — drop them into a temporary analysis state (with a
      // "Back to Review" button) instead of silently corrupting the
      // review's move list.  The comparison is against the snapshot
      // we took when review started, not against the live fullHistory
      // (which is about to be mutated by setFullHistory below).
      if (reviewingRef.current) {
        const origNext = reviewOriginalHistory[viewPlyRef.current];
        if (origNext !== result.san) {
          setAnalysisFromReviewPly(viewPlyRef.current);
        }
      }
      setViewPly((v) => v + 1);
      setFullHistory((h) => {
        // If we're in analysis mode (or in any mode where the user
        // has rewound and is now making a new move), truncate any
        // moves after the current view position. The new move
        // becomes the only continuation from here.
        if (settingsRef.current.gameMode === 'analysis') {
          return [...h.slice(0, viewPlyRef.current), result.san];
        }
        return [...h, result.san];
      });
      if (clockEnabledRef.current) {
        clockAddIncrementRef.current(result.color);
        clockSwitchToRef.current(g.turn());
      }

      if (captured) {
        setCaptures((prev) => {
          const key = captured.color === 'w' ? 'white' : 'black';
          return { ...prev, [key]: [...prev[key], captured] };
        });
      }

      const emit = emitRef.current;
      if (result.isCastle) emit({ type: 'castle', move: result });
      else if (result.isCapture) emit({ type: 'capture', move: result });
      else emit({ type: 'move', move: result });

      const nextSnap = g.snapshot();
      if (nextSnap.isCheckmate) {
        emit({ type: 'checkmate' });
        setGameEndReason({ kind: 'resign', side: nextSnap.turn === 'w' ? 'b' : 'w' });
      } else if (nextSnap.isStalemate || nextSnap.isDraw) {
        emit({ type: 'draw' });
        if (nextSnap.isStalemate) setGameEndReason({ kind: 'draw' });
      } else if (nextSnap.inCheck) emit({ type: 'check' });

      // Send move to Lichess if playing online
      const gameId = onlineGameIdRef.current;
      if (gameId) {
        const uci = result.from + result.to + (result.promotion ?? '');
        makeBoardMove(gameId, uci).catch(() => {});
      }

      const s = settingsRef.current;
      if (s.flipAfterMove && s.gameMode !== 'computer') {
        setTimeout(
          () => setOrientation((o) => (o === 'w' ? 'b' : 'w')),
          ANIMATION_DURATIONS_MS[s.animationSpeed],
        );
      }
      return result;
    },
    // Empty deps: the callback is stable across renders. All external
    // values are read through refs (declared above). This prevents the
    // infinite re-render loop that React error #185 was tripping.
    [],
  );

  // -------- Click handling --------
  /** Can the human actually move a piece RIGHT NOW (not a pre-move). */
  const canHumanMove = (): boolean => {
    if (pendingPromotion || animatingMove) return false;
    if (snapshot.isGameOver || gameEndReason) return false;
    if (settings.gameMode === 'analysis') return true; // free play in analysis
    if (
      settings.gameMode === 'computer' &&
      engineSide !== null &&
      snapshot.turn === engineSide
    ) {
      return false; // engine is thinking — pre-move only
    }
    return true;
  };

  /** True if it's the engine's turn in computer mode and the game is
   *  still in progress — i.e. the human may queue a pre-move. */
  const canPreMove = (): boolean => {
    if (pendingPromotion || animatingMove) return false;
    if (snapshot.isGameOver || gameEndReason) return false;
    return (
      settings.gameMode === 'computer' &&
      engineSide !== null &&
      snapshot.turn === engineSide
    );
  };

  const handleSquareClick = useCallback(
    (square: Square) => {
      const piece = game.pieceAt(square);

      // Left-click clears any user-drawn arrows and square highlights.
      // This works on ANY left-click (even when the human can't move —
      // e.g. it's the computer's turn, the game is over, an animation
      // is in progress, or a promotion is pending). It's the user's
      // "clear the board" affordance.
      if (arrows.length > 0 || squareHighlights.size > 0) {
        setArrows([]);
        setSquareHighlights(new Map());
        return;
      }

      // Pre-move handling: when the engine is thinking and the human
      // clicks a from→to pair of their own pieces, queue a pre-move
      // instead of executing it. The pre-move will fire as soon as
      // it becomes the human's turn (if still legal). The user may
      // queue multiple pre-moves in sequence.
      if (canPreMove()) {
        const humanColor = engineSide === 'w' ? 'b' : 'w';
        // No pending from-piece: this is the first click of a new
        // pre-move. We just record the from square.
        if (pendingPreMoveFrom === null) {
          if (piece && piece.color === humanColor) {
            setPendingPreMoveFrom(square);
          }
          return;
        }
        // There IS a pending from-piece. Clicks:
        if (square === pendingPreMoveFrom) {
          // Same square as the from-piece → cancel that from-piece.
          setPendingPreMoveFrom(null);
          return;
        }
        const fromPiece = game.pieceAt(pendingPreMoveFrom);
        // Click on another of the human's own pieces (different from
        // the pending from) → change the from.
        if (piece && piece.color === humanColor) {
          setPendingPreMoveFrom(square);
          return;
        }
        // Otherwise: it's the destination. Append to the queue.
        if (fromPiece) {
          const promo =
            fromPiece.type === 'p' && (square[1] === '1' || square[1] === '8')
              ? 'q'
              : undefined;
          setPreMoveQueue((q) => [
            ...q,
            { from: pendingPreMoveFrom, to: square, promotion: promo },
          ]);
          // Charge 0.1s penalty per pre-move (only if the clock is
          // running — no penalty in unrated analysis).
          if (clockEnabled) {
            clock.subtractSeconds(humanColor, 0.1);
          }
          // Reset the pending from so the user can queue another
          // pre-move on the next click.
          setPendingPreMoveFrom(null);
        }
        return;
      }

      if (!canHumanMove()) return;

      if (selected === null) {
        if (piece && piece.color === game.turn()) selectSquare(square);
        return;
      }

      if (square === selected) {
        clearSelection();
        return;
      }

      if (legalTargets.has(square) || captureTargets.has(square)) {
        const fromPiece = game.pieceAt(selected);
        const isPromotion =
          fromPiece?.type === 'p' && (square[1] === '1' || square[1] === '8');
        if (isPromotion) {
          setPendingPromotion({ from: selected, to: square, color: fromPiece!.color });
          return;
        }
        tryMove(selected, square);
        clearSelection();
        return;
      }

      // Switch to a different piece
      if (piece && piece.color === game.turn()) {
        selectSquare(square);
        return;
      }
      clearSelection();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      selected,
      legalTargets,
      captureTargets,
      snapshot.isGameOver,
      gameEndReason,
      pendingPromotion,
      animatingMove,
      tryMove,
      settings.gameMode,
      engineSide,
      arrows.length,
      squareHighlights.size,
      preMove,
    ],
  );

  function selectSquare(square: Square) {
    setSelected(square);
    const moves = game.legalMovesFrom(square);
    const targets = new Set<Square>();
    const captures = new Set<Square>();
    for (const m of moves) {
      if (m.isCapture) captures.add(m.to as Square);
      else targets.add(m.to as Square);
    }
    setLegalTargets(targets);
    setCaptureTargets(captures);
  }

  function clearSelection() {
    setSelected(null);
    setLegalTargets(new Set());
    setCaptureTargets(new Set());
  }

  const handlePieceDragStart = useCallback(
    (from: Square, piece: Piece) => {
      // Interrupt engine evaluation immediately so the UI stays responsive
      engineStop();
      // In computer mode during the engine's turn, dragging starts a
      // pre-move (the human may be queueing a move for their next
      // turn). In other cases, dragging starts a real move.
      if (canPreMove()) {
        setPendingPreMoveFrom(from);
        return;
      }
      if (!canHumanMove()) return;
      if (piece.color !== game.turn()) return;
      selectSquare(from);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [snapshot.isGameOver, gameEndReason, animatingMove, settings.gameMode, engineSide, engineStop],
  );

  const handleDropOnSquare = useCallback(
    (to: Square) => {
      if (animatingMove) return;
      // If the user just started a pre-move via drag, the drop
      // completes it.
      if (pendingPreMoveFrom !== null) {
        const fromPiece = game.pieceAt(pendingPreMoveFrom);
        if (fromPiece) {
          const promo =
            fromPiece.type === 'p' && (to[1] === '1' || to[1] === '8')
              ? 'q'
              : undefined;
          setPreMoveQueue((q) => [
            ...q,
            { from: pendingPreMoveFrom, to, promotion: promo },
          ]);
          const humanColor: 'w' | 'b' =
            engineSide === 'w' ? 'b' : 'w';
          if (clockEnabled) {
            clock.subtractSeconds(humanColor, 0.1);
          }
        }
        setPendingPreMoveFrom(null);
        return;
      }
      if (preMoveQueue.length > 0) {
        // Already have queued pre-moves — ignore further drops
        // until the engine's move resolves.
        return;
      }
      if (!selected) return;
      if (!legalTargets.has(to) && !captureTargets.has(to)) {
        clearSelection();
        return;
      }
      const fromPiece = game.pieceAt(selected);
      if (!fromPiece) return;
      const isPromotion = fromPiece.type === 'p' && (to[1] === '1' || to[1] === '8');
      if (isPromotion) {
        setPendingPromotion({ from: selected, to, color: fromPiece.color });
        return;
      }
      tryMove(selected, to);
      clearSelection();
    },
    [selected, legalTargets, captureTargets, animatingMove, tryMove, pendingPreMoveFrom, preMoveQueue.length, clock, clockEnabled, engineSide],
  );

  const handleDragEnd = useCallback(() => clearSelection(), []);

  // -------- Promotion --------
  const onChoosePromotion = (piece: 'q' | 'r' | 'b' | 'n') => {
    if (!pendingPromotion) return;
    tryMove(pendingPromotion.from, pendingPromotion.to, piece);
    setPendingPromotion(null);
    clearSelection();
  };
  const onCancelPromotion = () => setPendingPromotion(null);

  // -------- Game lifecycle --------
  const resetGame = () => {
    game.reset();
    setFen(game.fen());
    setSelected(null);
    setLegalTargets(new Set());
    setCaptureTargets(new Set());
    setLastMove(null);
    setAnimatingMove(null);
    setCaptures({ white: [], black: [] });
    setViewPly(0);
    setFullHistory([]);
    setEngineSide(null);
    engine.clearBestMove();
    engine.stop();
    clock.reset({ initialSeconds: 0, incrementSeconds: 0 });
    setClockEnabled(false);
    setGameEndReason(null);
    setDrawOffer(null);
    setReviewing(false);
    setArrows([]);
    setSquareHighlights(new Map());
    setPreMoveQueue([]);
    setPendingPreMoveFrom(null);
  };

  // -------- Arrow drawing (right-click drag, chess.com style) --------
  const onArrowDraw = useCallback(
    (from: Square, to: Square, color: ArrowColor) => {
      setArrows((prev) => {
        // If an arrow in the same color exists in the same direction,
        // remove it (toggle off). If one exists in the opposite
        // direction with the same color, replace it.
        const same = prev.findIndex(
          (a) => a.from === from && a.to === to && a.color === color,
        );
        if (same >= 0) {
          const next = prev.slice();
          next.splice(same, 1);
          return next;
        }
        const reverse = prev.findIndex(
          (a) => a.from === to && a.to === from && a.color === color,
        );
        if (reverse >= 0) {
          const next = prev.slice();
          next.splice(reverse, 1);
          next.push({ from, to, color });
          return next;
        }
        // Multiple arrows are allowed from a single square (different
        // targets, different colors). We deliberately do NOT remove
        // existing arrows from `from` — the user can have many
        // outgoing arrows from one square.
        return [...prev, { from, to, color }];
      });
    },
    [],
  );

  const onArrowEraseAt = useCallback((square: Square) => {
    setArrows((prev) => prev.filter((a) => a.from !== square && a.to !== square));
  }, []);

  // Right-click (no drag) on a square toggles a single-square highlight in
  // the currently selected color. Same color+square removes the highlight.
  const onSquareRightClick = useCallback(
    (square: Square, color: ArrowColor) => {
      setSquareHighlights((prev) => {
        const next = new Map(prev);
        if (next.get(square) === color) {
          next.delete(square);
        } else {
          next.set(square, color);
        }
        return next;
      });
    },
    [],
  );

  const onClearPreMoves = useCallback(() => {
    setPreMoveQueue([]);
    setPendingPreMoveFrom(null);
  }, []);

  const onClearArrows = useCallback(() => {
    setArrows([]);
    setSquareHighlights(new Map());
  }, []);

  // Esc clears all user-drawn arrows and highlights
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setArrows([]);
        setSquareHighlights(new Map());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onStartNewGame = (config: GameConfig) => {
    resetGame();

    setCommittedSettings({
      ...settings,
      gameMode: config.mode,
      engineLevel: config.level ?? settings.engineLevel,
      playerSide: config.side ?? settings.playerSide,
    });

    if (config.mode === 'computer') {
      setEngineSide(pickEngineSide(config.side ?? settings.playerSide));
      const playerColor = config.side ?? settings.playerSide;
      if (playerColor === 'w' || playerColor === 'b') {
        setOrientation(playerColor);
      }
    } else {
      setEngineSide(null);
    }

    if (config.mode === 'online') {
      const token = getStoredToken();
      if (!token) {
        setSettingsOpen(true);
        setNewGameOpen(false);
        return;
      }
      setOnlineOpponentName(config.opponent ?? null);
      const total = config.timeMin * 60 + config.timeSec;
      onlineTimeConfigRef.current = { limit: total, increment: config.increment };
      setOnlineGameId('__pending__');
    }

    if (isPlayMode(config.mode)) {
      const totalSeconds = config.timeMin * 60 + config.timeSec;
      if (totalSeconds > 0 || config.increment > 0) {
        clock.reset({ initialSeconds: totalSeconds, incrementSeconds: config.increment });
        setClockEnabled(true);
        clock.switchTo('w');
      } else {
        clock.reset({ initialSeconds: 0, incrementSeconds: 0 });
        setClockEnabled(false);
      }
    } else {
      clock.reset({ initialSeconds: 0, incrementSeconds: 0 });
      setClockEnabled(false);
    }

    setNewGameOpen(false);
  };

  // -------- Online game effect --------
  useEffect(() => {
    if (!onlineGameId || onlineGameId === '__pending__') return;

    const token = getStoredToken();
    if (!token) return;

    const onGameFull = (data: LichessGameFull) => {
      if (data.state.moves) {
        const g = new GameState(data.initialFen);
        const moveList = data.state.moves.split(' ');
        for (const uci of moveList) {
          try { g.moveUci(uci); } catch { break; }
        }
        setFen(g.fen());
        setFullHistory(g.history());
        setViewPly(g.history().length);
      }
      setOnlineGameId(data.id);
    };

    const onGameState = (data: GameStateEvent) => {
      if (!data.moves) return;
      const g = new GameState();
      const moveList = data.moves.split(' ');
      for (const uci of moveList) {
        try { g.moveUci(uci); } catch { break; }
      }
      setFen(g.fen());
      setFullHistory(g.history());
      setViewPly(g.history().length);
      if (data.winner) {
        setGameEndReason({ kind: 'resign', side: data.winner === 'white' ? 'w' : 'b' });
      } else if (data.status === 'draw' || data.status === 'stalemate') {
        setGameEndReason({ kind: 'draw' });
      }
    };

    const onError = (err: Error) => {
      console.error('Online game stream error:', err);
    };

    onlineAbortRef.current = streamGameEvents(onlineGameId, onGameFull, onGameState, onError);

    return () => {
      onlineAbortRef.current?.abort();
      onlineAbortRef.current = null;
    };
  }, [onlineGameId]);

  // Effect to create challenge when pending
  useEffect(() => {
    if (onlineGameId !== '__pending__') return;

    const token = getStoredToken();
    if (!token) return;

    (async () => {
      const tc = onlineTimeConfigRef.current;
      const clockLimit = tc.limit > 0 ? tc.limit : undefined;
      const clockIncrement = tc.increment > 0 ? tc.increment : undefined;

      if (onlineOpponentName) {
        const result = await createChallenge(onlineOpponentName, {
          rated: false,
          clockLimit: clockLimit ? Math.round(clockLimit) : undefined,
          clockIncrement: clockIncrement || undefined,
          color: 'random',
        });
        if (result) {
          setOnlineGameId(result.id);
        } else {
          console.error('Failed to create challenge');
          setOnlineGameId(null);
        }
      } else {
        const result = await createAiChallenge(1, {
          clockLimit: clockLimit ? Math.round(clockLimit) : undefined,
          clockIncrement: clockIncrement || undefined,
          color: 'random',
        });
        if (result) {
          setOnlineGameId(result.id);
        } else {
          console.error('Failed to create AI challenge');
          setOnlineGameId(null);
        }
      }
    })();
  }, [onlineGameId, onlineOpponentName]);

  // -------- Game import --------
  // Handle import from Lichess, PGN, or FEN.
  const onImportGame = (imported: { moves: string[]; headers: Record<string, string>; fen?: string }) => {
    try {
      localStorage.setItem('chess-analyzer.imported-game', JSON.stringify(imported));
    } catch {
      /* ignore */
    }
    setLichessHeaders(imported.headers);

    if (imported.fen && imported.moves.length === 0) {
      // Single FEN position import.
      setFullHistory([]);
      setFen(imported.fen);
      setViewPly(0);
    } else {
      const tempGame = new GameState(imported.fen);
      const validMoves: string[] = [];
      for (const san of imported.moves) {
        try {
          tempGame.moveSan(san);
          validMoves.push(san);
        } catch {
          break;
        }
      }
      setFullHistory(validMoves);
      setFen(tempGame.fen());
      setViewPly(validMoves.length);
    }

    setLastMove(null);
    setSelected(null);
    setLegalTargets(new Set());
    setCaptureTargets(new Set());
    setAnimatingMove(null);
    setPendingPromotion(null);
    setGameEndReason(null);
    setDrawOffer(null);
    setReviewing(true);
    setArrows([]);
    setSquareHighlights(new Map());
    setPreMoveQueue([]);
    setPendingPreMoveFrom(null);
    setEngineSide(null);
    setClockEnabled(false);
    clock.reset({ initialSeconds: 0, incrementSeconds: 0 });
    setCaptures({ white: [], black: [] });
    setCommittedSettings({
      ...settings,
      gameMode: 'analysis',
    });
  };

  const onHistorySelect = (moves: string, headers: Record<string, string>) => {
    const g = new GameState();
    const validMoves: string[] = [];
    for (const uci of moves.split(' ')) {
      try { g.moveUci(uci); validMoves.push(g.history().slice(-1)[0]); } catch { break; }
    }
    onImportGame({ moves: validMoves, headers });
  };

  // -------- History navigation (pure navigation, never deletes) --------
  const jumpToPly = (ply: number) => {
    if (animatingMove) return;
    if (ply < 0) {
      game.reset();
      setFen(INITIAL_FEN);
      setViewPly(0);
      setLastMove(null);
      setSelected(null);
      return;
    }
    game.reset();
    for (let i = 0; i < ply && i < fullHistory.length; i++) {
      game.moveSan(fullHistory[i]);
    }
    setFen(game.fen());
    setViewPly(ply);
    if (ply > 0) {
      const moves = game.historyVerbose();
      const m = moves[moves.length - 1];
      setLastMove(m ? { from: m.from as Square, to: m.to as Square } : null);
      // Play the move's sound effect so the user hears the moves
      // as they scrub through the game in review / analysis.
      if (m) {
        const isCastle =
          (m.flags as string).includes('k') || (m.flags as string).includes('q');
        if (isCastle) emit({ type: 'castle', move: m });
        else if (m.captured) emit({ type: 'capture', move: m });
        else emit({ type: 'move', move: m });
      }
    } else {
      setLastMove(null);
    }
    setSelected(null);
  };
  const onJumpTo = (ply: number) => jumpToPly(ply);
  const onJumpStart = () => jumpToPly(0);
  const onJumpBack = () => jumpToPly(Math.max(0, viewPly - 1));
  // One click = one move forward, regardless of which color made
  // the next move. Matches the standard chess.com / Lichess behavior.
  const onJumpForward = () =>
    jumpToPly(Math.min(fullHistory.length, viewPly + 1));
  const onJumpEnd = () => jumpToPly(fullHistory.length);

  const onFlip = () => setOrientation((o) => (o === 'w' ? 'b' : 'w'));

  // -------- Game end / review --------
  const isGameEnded = !!(snapshot.isGameOver || gameEndReason);
  const isReviewMode = reviewing && isGameEnded;

  // Auto-stop engine if game ended. Also stop the clock so the
  // user can review without the time ticking. We reference the
  // clock via a ref so we don't re-fire this effect every render
  // (the useChessClock hook returns a new object each render, which
  // would otherwise cause an infinite update loop).
  const clockRef = useRef(clock);
  clockRef.current = clock;
  const engineStopRef = useRef(engineStop);
  engineStopRef.current = engineStop;
  useEffect(() => {
    if (isGameEnded) {
      void engineStopRef.current();
      clockRef.current.switchTo(null);
      setPreMoveQueue([]);
      setPendingPreMoveFrom(null);
    }
  }, [isGameEnded]);

  // Pause the clock whenever we're in review mode (chess.com-style:
  // review freezes the clock so the user can analyze without
  // pressure). We use a ref to `clock` so this doesn't re-run on
  // every render (the chess clock returns a new object each render).
  useEffect(() => {
    if (isReviewMode) {
      clockRef.current.switchTo(null);
    }
  }, [isReviewMode]);

  // Esc key exits fullscreen board mode.
  useEffect(() => {
    if (!boardFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBoardFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [boardFullscreen]);

  // Arrow-key navigation through moves. ←/↓ step backward, →/↑ step
  // forward, Home/End jump to start/end. We only intercept these
  // keys when the user isn't typing in an input/textarea.
  // Hold-to-repeat with acceleration for smooth navigation.
  const navRef = useRef({ onJumpBack, onJumpForward, onJumpStart, onJumpEnd, emit });
  navRef.current = { onJumpBack, onJumpForward, onJumpStart, onJumpEnd, emit };
  useEffect(() => {
    // Single press = one move. Hold for >1s = auto-repeat.
    // Initial delay: 350ms (so a quick tap only moves one).
    // After first repeat: 100ms (so subsequent moves are fast).
    let heldKey: string | null = null;
    let repeatTimer: number | null = null;
    let firstRepeatTimer: number | null = null;
    let hasRepeated = false;

    // Build a LegalMove from a SAN string by looking it up in the
    // current chess.js game history.  Used to emit accurate sound
    // effects (capture / castle / check) during navigation.
    const buildNavMove = (san: string, color: 'w' | 'b'): import('./chess/GameState').LegalMove => {
      const g = gameRef.current;
      const verbose = g.chess.history({ verbose: true }) as Array<{
        from: string; to: string; piece: string;
        flags: string; san: string; color: 'w' | 'b';
        isCapture?: boolean; isCastle?: boolean; isEnPassant?: boolean; isPromotion?: boolean;
      }>;
      const last = verbose[verbose.length - 1];
      if (!last || last.san !== san) {
        // Fallback: emit a generic move so the user still hears a click.
        return {
          from: 'a1', to: 'a1', flags: '', piece: 'p',
          san: '', color, isCapture: false, isCastle: false,
          isEnPassant: false, isPromotion: false,
        };
      }
      return {
        from: last.from as Square, to: last.to as Square, piece: last.piece as 'p' | 'n' | 'b' | 'r' | 'q' | 'k',
        flags: last.flags, san: last.san, color: last.color,
        isCapture: !!last.isCapture,
        isCastle: last.flags.includes('k') || last.flags.includes('q'),
        isEnPassant: !!last.isEnPassant,
        isPromotion: !!last.isPromotion,
      };
    };

    const cancelRepeat = () => {
      if (repeatTimer !== null) {
        window.clearTimeout(repeatTimer);
        repeatTimer = null;
      }
      if (firstRepeatTimer !== null) {
        window.clearTimeout(firstRepeatTimer);
        firstRepeatTimer = null;
      }
      heldKey = null;
      hasRepeated = false;
    };

    const step = (key: string) => {
      const n = navRef.current;
      if (key === 'ArrowLeft' || key === 'ArrowDown') {
        // Going back: play the sound of the move we're leaving behind
        // (the one at the new viewPly, i.e. the last move we just
        // un-replayed).
        const g = gameRef.current;
        g.reset();
        const h = fullHistoryRef.current;
        const targetPly = Math.max(0, viewPlyRef.current - 1);
        for (let i = 0; i < targetPly && i < h.length; i++) g.moveSan(h[i]);
        const san = h[targetPly];
        const nextColor = (targetPly % 2 === 0 ? 'w' : 'b') as 'w' | 'b';
        if (san) {
          const m = buildNavMove(san, nextColor);
          const isCastle = m.isCastle;
          if (isCastle) n.emit({ type: 'castle', move: m });
          else if (m.isCapture) n.emit({ type: 'capture', move: m });
          else n.emit({ type: 'move', move: m });
          // Check for check / checkmate after the move.
          if (g.inCheck()) {
            if (g.isCheckmate()) n.emit({ type: 'checkmate' });
            else n.emit({ type: 'check' });
          }
        }
        n.onJumpBack();
      } else if (key === 'ArrowRight' || key === 'ArrowUp') {
        // Going forward: play the sound of the move we're entering
        // (the one at the new viewPly).
        n.onJumpForward();
        const g = gameRef.current;
        const h = fullHistoryRef.current;
        const newPly = Math.min(h.length, viewPlyRef.current);
        const san = h[newPly - 1];
        const nextColor = (newPly % 2 === 0 ? 'w' : 'b') as 'w' | 'b';
        if (san) {
          const m = buildNavMove(san, nextColor);
          const isCastle = m.isCastle;
          if (isCastle) n.emit({ type: 'castle', move: m });
          else if (m.isCapture) n.emit({ type: 'capture', move: m });
          else n.emit({ type: 'move', move: m });
          if (g.inCheck()) {
            if (g.isCheckmate()) n.emit({ type: 'checkmate' });
            else n.emit({ type: 'check' });
          }
        }
      }
    };

    const scheduleRepeat = () => {
      if (!heldKey) return;
      // After the first repeat (which has been delayed by 350ms), we
      // repeat every 80ms so the user gets fast navigation.
      repeatTimer = window.setTimeout(() => {
        if (!heldKey) return;
        step(heldKey);
        if (heldKey) scheduleRepeat();
      }, 80);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) {
        return;
      }
      const n = navRef.current;
      if (e.key === 'Home') {
        e.preventDefault();
        n.onJumpStart();
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        n.onJumpEnd();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        // Ignore the browser's auto-repeat keydown events. Our own
        // timer (set after the initial press) drives the repeat loop.
        if (e.repeat) return;
        // Already holding the same key — ignore so a single press
        // only moves one step.
        if (heldKey === e.key) return;
        cancelRepeat();
        heldKey = e.key;
        // Single step on the initial press.
        step(e.key);
        // After 1 second of holding, start auto-repeating.
        firstRepeatTimer = window.setTimeout(() => {
          if (heldKey !== e.key) return;
          hasRepeated = true;
          scheduleRepeat();
        }, 1000);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        if (e.key === heldKey) {
          cancelRepeat();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelRepeat();
    };
  }, []);

  // If the user is in the middle of a live game, warn them before
  // they navigate away (refresh, close tab, back button). This is
  // a browser-native confirm dialog — it can't be styled but it
  // works reliably.
  useEffect(() => {
    if (!isLivePlay || isGameEnded) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Modern browsers ignore the custom message and show their own.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isLivePlay, isGameEnded]);

  // Also intercept in-app navigation buttons (the "Lichess" import
  // or "New Game" button) so they prompt before clobbering an
  // in-progress game.

  // Draw / resign only in play modes. We do NOT allow draw offers
  // against the computer (the engine can't accept / decline) — the
  // user can just resign or play on. Resign always asks for
  // confirmation via a modal so a stray click doesn't end the game.
  const canOfferDraw = settings.gameMode === 'local';
  const canResign = isLivePlay;
  const [resignPrompt, setResignPrompt] = useState<{
    side: 'w' | 'b';
  } | null>(null);
  const [leavePrompt, setLeavePrompt] = useState<null | 'unsaved' | 'live'>(null);

  const onOfferDraw = () => {
    if (!canOfferDraw) return;
    if (isGameEnded) return;
    setDrawOffer(game.turn());
  };
  const onAcceptDraw = () => {
    setDrawOffer(null);
    setGameEndReason({ kind: 'draw' });
  };
  // onDeclineDraw kept for symmetry with onAcceptDraw; both wired
  // through the draw-offer UI when it's shown.
  const onDeclineDraw = () => setDrawOffer(null);
  void onAcceptDraw;
  void onDeclineDraw;

  const onResign = () => {
    if (!canResign || isGameEnded) return;
    if (settings.gameMode === 'computer' && engineSide !== null) {
      const human: 'w' | 'b' = engineSide === 'w' ? 'b' : 'w';
      setResignPrompt({ side: human });
    } else {
      setResignPrompt({ side: game.turn() });
    }
  };
  const confirmResign = () => {
    if (!resignPrompt) return;
    setGameEndReason({ kind: 'resign', side: resignPrompt.side });
    setResignPrompt(null);
    const gid = onlineGameIdRef.current;
    if (gid) resignGame(gid).catch(() => {});
  };

  const onReview = () => {
    // The game has ended; jump to the start so the user can review with
    // the engine thinking on every position they navigate to.
    // Also wipe stale right-click colors and arrows so the board starts
    // review in a clean state — otherwise the squares the user tinted
    // while playing are still highlighted, which looks "messed".
    // Snapshot the actual game history so we can tell, on every move
    // the user makes during review, whether it matches the next move
    // of the real game (= play through) or is a deviation (= auto-
    // analysis with a "Back to Review" escape hatch).
    setSquareHighlights(new Map());
    setArrows([]);
    setReviewOriginalHistory([...fullHistory]);
    setAnalysisFromReviewPly(null);
    setReviewing(true);
    clock.switchTo(null);
    jumpToPly(0);
  };
  const onExitReview = () => {
    moveClassifications.cancelReview();
    void engineStop();
    setReviewing(false);
    clock.switchTo(null);
  };
  // Enter analysis mode (no classification pass, just engine eval on
  // whatever ply the user navigates to).  Used by the mobile
  // "Analysis" button on the game-over footer.
  const onEnterAnalysis = () => {
    setCommittedSettings({ ...settings, gameMode: 'analysis' });
    clock.switchTo(null);
  };
  // Restore the user to the exact review position they were at when
  // they deviated.  This is the "Back to Review" button on the
  // auto-analysis banner that appears when the user makes a non-game
  // move during review.
  const onBackToReview = () => {
    if (analysisFromReviewPly === null) return;
    const ply = analysisFromReviewPly;
    setAnalysisFromReviewPly(null);
    setReviewing(true);
    jumpToPly(ply);
  };

  // -------- Engine integration --------
  // The engine should think:
  //   - during analysis mode (anytime the user is exploring)
  //   - when the user is reviewing past moves (post-game review)
  //   - when it's the engine's turn in computer mode and the game is
  //     still in progress (so the computer can play its moves)
  const isComputerPlaying =
    settings.gameMode === 'computer' &&
    !reviewing &&
    engineSide !== null &&
    viewPly === fullHistory.length &&
    snapshot.turn === engineSide &&
    !isGameEnded &&
    !gameEndReason;
  // The engine runs (think + emit bestmove) in analysis mode, when
  // reviewing past moves, and when it's the computer's turn.  The
  // eval bar in review mode reads the same live engine as analysis
  // mode — the per-ply classification pass runs on a separate
  // background engine so it never interrupts the live search.
  const isEngineThinking =
    settings.gameMode === 'analysis' || reviewing || isComputerPlaying;

  useEffect(() => {
    if (isEngineThinking) {
      engineRequestEval(fen);
    } else {
      void engineStop();
    }
  }, [fen, isEngineThinking, engineRequestEval, engineStop]);

  // When the engine finishes evaluating in analysis mode, record the
  // eval for the current ply so it shows in the move list. Updates
  // every time the engine refines the eval (e.g. deeper search).
  useEffect(() => {
    if (settings.gameMode !== 'analysis') return;
    if (engine.scoreCp === null && engine.scoreMate === null) return;
    const ply = viewPly;
    analysisEvalsRef.current.set(ply, {
      cp: engine.scoreCp,
      mate: engine.scoreMate,
      bestMove: engine.bestMove,
    });
    forceRender((v) => v + 1);
  }, [engineEvalVersion, viewPly, settings.gameMode, engine.scoreCp, engine.scoreMate, engine.bestMove]);

  // Pre-move: when it's the human's turn in computer mode and at
  // least one pre-move is queued, play the next one if it's still
  // legal. Otherwise drop it silently. We play moves one at a time;
  // each successful play updates the fen, which re-triggers this
  // effect to handle the next item in the queue.
  useEffect(() => {
    if (preMoveQueue.length === 0) return;
    if (settings.gameMode !== 'computer') return;
    if (engineSide === null) return;
    if (snapshot.turn === engineSide) return; // still engine's turn
    if (isGameEnded || gameEndReason) {
      setPreMoveQueue([]);
      setPendingPreMoveFrom(null);
      return;
    }
    if (animatingMove) return; // wait for the engine's move to finish animating
    const next = preMoveQueue[0];
    if (!next) return;
    const legal = game.legalMovesFrom(next.from);
    const stillLegal = legal.some(
      (m) =>
        m.to === next.to &&
        (m.promotion ?? undefined) === next.promotion,
    );
    if (stillLegal) {
      setPreMoveQueue((q) => q.slice(1));
      tryMove(next.from, next.to, next.promotion);
    } else {
      // The queued move isn't legal (e.g. the engine took our piece).
      // Drop the entire queue silently.
      setPreMoveQueue([]);
      setPendingPreMoveFrom(null);
    }
  }, [
    preMoveQueue,
    settings.gameMode,
    engineSide,
    snapshot.turn,
    isGameEnded,
    gameEndReason,
    animatingMove,
    fen,
    tryMove,
  ]);

  // Apply engine's best move
  useEffect(() => {
    if (
      engineBestMove &&
      !reviewing &&
      settings.gameMode === 'computer' &&
      engineSide !== null &&
      snapshot.turn === engineSide &&
      !isGameEnded &&
      !gameEndReason
    ) {
      const m = engineBestMove;
      engineClearBestMove();
      const from = m.slice(0, 2) as Square;
      const to = m.slice(2, 4) as Square;
      const promo = m.length > 4 ? (m[4] as 'q' | 'r' | 'b' | 'n') : undefined;
      tryMove(from, to, promo);
    } else if (
      !engineBestMove &&
      !reviewing &&
      settings.gameMode === 'computer' &&
      engineSide !== null &&
      snapshot.turn === engineSide &&
      !isGameEnded &&
      !gameEndReason
    ) {
      // Cloud eval returned no data for this position — pick a random
      // legal move so the game doesn't hang.
      const legal = game.legalMoves();
      if (legal.length > 0) {
        const choice = legal[Math.floor(Math.random() * legal.length)];
        if (choice) {
          const promo = choice.promotion
            ? (choice.promotion as 'q' | 'r' | 'b' | 'n')
            : undefined;
          window.setTimeout(
            () => tryMove(choice.from as Square, choice.to as Square, promo),
            500,
          );
        }
      }
    }
  }, [engineBestMove, engineEvalVersion, settings.gameMode, engineSide, isGameEnded, gameEndReason, snapshot.turn, tryMove, engineClearBestMove, reviewing]);

  // -------- Status text --------
  // Eval bar only in analysis / review — never during an active play
  // (vs computer or vs local) so the human can't see the live eval.
  const showEvalBar =
    settings.evalBarEnabled &&
    (settings.gameMode === 'analysis' || reviewing);

  // Both the live engine and the per-ply classification pass return
  // centipawns from White's point of view, so no sign flip is needed.
  // The eval bar always reads the live engine — same code path as the
  // analysis page — so values match Lichess.  The background engine
  // only feeds classification tags and per-ply best lines.
  const scoreCpWhite: number | null = engine.scoreCp;
  const scoreMateWhite: number | null = engine.scoreMate;

  // Best line PV — always the live engine's current best line.
  // Per-ply best lines (for the move list) still come from the
  // background engine via moveClassifications.linesByPly.
  const bestLinePv: string[] | null = engine.bestLine?.pv ?? null;

  const bestLineDepth: number | null = engine.bestLine?.depth ?? null;

  const engineStatusText = (() => {
    if (engine.status === 'ready') return `Engine ready \u00b7 depth ${bestLineDepth ?? '\u2014'}`;
    if (engine.status === 'thinking') return 'Engine thinking\u2026';
    if (engine.status === 'error') return 'Engine unavailable';
    return 'Engine idle';
  })();

  // Compact status text. Just the side-to-move and a short
  // game-end summary. Player names, ratings, and opening names
  // are surfaced in the side-panel move list header so the status
  // bar can stay a single fixed-height line.
  const statusText = (() => {
    if (gameEndReason?.kind === 'draw') return 'Draw';
    if (gameEndReason?.kind === 'resign') {
      return `${gameEndReason.side === 'w' ? 'White' : 'Black'} resigns`;
    }
    if (clockEnabled && clock.winner) {
      return `${clock.winner === 'w' ? 'White' : 'Black'} wins on time`;
    }
    if (snapshot.isCheckmate) {
      return `Checkmate — ${snapshot.turn === 'w' ? 'Black' : 'White'} wins`;
    }
    if (snapshot.isStalemate) return 'Stalemate';
    if (snapshot.isDraw) return 'Draw';
    if (drawOffer && settings.gameMode === 'local') {
      return `${drawOffer === 'w' ? 'White' : 'Black'} offers a draw`;
    }
    if (settings.gameMode === 'analysis') {
      return `${snapshot.turn === 'w' ? 'White' : 'Black'} to move`;
    }
    if (settings.gameMode === 'computer' && engineSide !== null) {
      const side = snapshot.turn === engineSide ? 'Computer' : 'You';
      return `${side} to move`;
    }
    return `${snapshot.turn === 'w' ? 'White' : 'Black'} to move`;
  })();

  const bottomSide: 'w' | 'b' = orientation;
  const topSide: 'w' | 'b' = orientation === 'w' ? 'b' : 'w';

  return (
    <div
      className={`app ${isReviewMode ? 'review-mode' : ''} ${boardFullscreen ? 'board-fullscreen' : ''} ${isLivePlay && !isGameEnded ? 'game-active' : ''}`}
    >
      {/* === Top bar: hamburger menu + actions === */}
      <header className="cc-topbar">
        <div className="cc-topbar-left">
          <button className="cc-icon-btn" onClick={() => setSidebarOpen((v) => !v)} title="Menu">
            <span className="icon-font-chess hamburger">☰</span>
          </button>
          <button className="cc-icon-btn" onClick={onFlip} title="Flip the board">
            <span className="icon-font-chess repeat" />
          </button>
        </div>
        <div className="cc-topbar-center" />
        <div className="cc-topbar-right">
          {!isLivePlay && (
            <button className="cc-topbar-btn" onClick={() => setNewGameOpen(true)}>New Game</button>
          )}
          {!isLivePlay && (
            <button className="cc-topbar-btn" onClick={() => setExportOpen(true)} title="Export game as PGN or FEN">
              Export
            </button>
          )}
          {!isLivePlay && (
            <button className="cc-topbar-btn" onClick={() => setLichessOpen(true)} title="Import a game from Lichess, PGN, or FEN">
              <span className="icon-font-chess lichess" aria-hidden="true">🦊</span> Import
            </button>
          )}
          <button className="cc-icon-btn" onClick={() => setBoardFullscreen((v) => !v)} title={boardFullscreen ? 'Exit fullscreen' : 'Expand board'}>
            {boardFullscreen ? '⤡' : '⤢'}
          </button>
        </div>
      </header>

      <main className="cc-main">
        <div className="cc-board-area">
          {/* === "Back to Review" banner ===
              Shown when the user is in review mode and makes a move
              that is NOT the next move of the actual game.  The board
              stays interactive (engine eval, free navigation) but the
              "Back to Review" button returns them to the exact ply
              they were on when they deviated.  Visible on both
              desktop and mobile. */}
          {analysisFromReviewPly !== null && (
            <div className="cc-back-to-review-banner">
              <span className="cc-back-to-review-label">
                You're in analysis mode — this move is not part of the game.
              </span>
              <button
                type="button"
                className="cc-back-to-review-btn"
                onClick={onBackToReview}
              >
                ← Back to Review (move {analysisFromReviewPly})
              </button>
            </div>
          )}

          {/* === Mobile-only moves strip (top of page on mobile) ===
              Scrolls horizontally; each move jumps to that ply; the
              currently-viewed move is highlighted.  Hidden on desktop
              via CSS. */}
          {fullHistory.length > 0 && (
            <div className="cc-mobile-moves-strip">
              {Array.from({ length: Math.ceil(fullHistory.length / 2) }, (_, i) => {
                const whiteIdx = i * 2;
                const blackIdx = i * 2 + 1;
                return (
                  <span key={i} className="cc-mobile-move-pair">
                    <span className="cc-mobile-move-num">{i + 1}.</span>
                    {fullHistory[whiteIdx] && (
                      <button
                        type="button"
                        className={`cc-mobile-move${viewPly === whiteIdx + 1 ? ' active' : ''}`}
                        onClick={() => onJumpTo(whiteIdx + 1)}
                      >
                        {fullHistory[whiteIdx]}
                      </button>
                    )}
                    {fullHistory[blackIdx] && (
                      <button
                        type="button"
                        className={`cc-mobile-move${viewPly === blackIdx + 1 ? ' active' : ''}`}
                        onClick={() => onJumpTo(blackIdx + 1)}
                      >
                        {fullHistory[blackIdx]}
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {/* === Board column: top player + board + bottom player === */}
          <div className="cc-board-column">
            {/* Game title — centered with the board */}
            <div className="cc-game-title">
              {lichessHeaders?.White && lichessHeaders?.Black ? (
                <span className="cc-game-players">
                  {lichessHeaders.White}
                  {lichessHeaders.whiteRating && (
                    <span className="cc-game-rating"> ({lichessHeaders.whiteRating})</span>
                  )}
                  <span className="cc-game-vs">vs</span>
                  {lichessHeaders.Black}
                  {lichessHeaders.blackRating && (
                    <span className="cc-game-rating"> ({lichessHeaders.blackRating})</span>
                  )}
                  {lichessHeaders.Result && (
                    <span className="cc-game-result"> · {lichessHeaders.Result}</span>
                  )}
                </span>
              ) : (
                <span className="cc-game-players">
                  {topSide === 'w' ? 'White' : 'Black'} vs {bottomSide === 'w' ? 'White' : 'Black'}
                </span>
              )}
              {(lichessHeaders?.Opening || moveClassifications.openingName) && (
                <div className="cc-game-opening">
                  {lichessHeaders?.Opening ?? moveClassifications.openingName}
                </div>
              )}
            </div>
            {/* Top player bar (clock, name, captures) */}
            <div className="cc-player-strip top">
              {clockEnabled && (
                <ClockDisplay
                  side={topSide}
                  seconds={topSide === 'w' ? clock.whiteSeconds : clock.blackSeconds}
                  active={clock.running === topSide}
                  label={topSide === 'w' ? 'White' : 'Black'}
                />
              )}
              <div
                className={`cc-player-name cc-player-${topSide === 'w' ? 'white' : 'black'}`}
              >
                <span className="cc-player-username">
                  {topSide === 'w'
                    ? lichessHeaders?.White ?? 'White'
                    : lichessHeaders?.Black ?? 'Black'}
                </span>
                <span className="cc-player-rating">
                  {topSide === 'w'
                    ? lichessHeaders?.whiteRating
                      ? `(${lichessHeaders.whiteRating})`
                      : ''
                    : lichessHeaders?.blackRating
                      ? `(${lichessHeaders.blackRating})`
                      : ''}
                </span>
                <CapturedRow captures={captures} side={topSide} />
              </div>
            </div>

            {/* Board + eval bar */}
            <div className="cc-board-frame">
              {showEvalBar && (settings.evalBarPosition === 'top' || settings.evalBarPosition === 'bottom') && (
                <div className={`cc-eval-bar-wrap cc-eval-pos-${settings.evalBarPosition}`}>
                  <EvalBar
                    scoreCp={scoreCpWhite}
                    scoreMate={scoreMateWhite}
                    showText
                    orientation="horizontal"
                    position={settings.evalBarPosition}
                    title={engine.bestLine ? `Depth ${engine.bestLine.depth}` : 'Eval'}
                    status={engine.status}
                    bestLine={engine.bestLine}
                  />
                </div>
              )}
              <div className={`cc-board-wrap ${showEvalBar ? `cc-eval-pos-${settings.evalBarPosition}` : ''}`}>
                {showEvalBar && (settings.evalBarPosition === 'left' || settings.evalBarPosition === 'right') && (
                  <div className={`cc-eval-bar-wrap cc-eval-pos-${settings.evalBarPosition}`}>
                    <EvalBar
                      scoreCp={scoreCpWhite}
                      scoreMate={scoreMateWhite}
                      showText
                      orientation="vertical"
                      position={settings.evalBarPosition}
                      title={engine.bestLine ? `Depth ${engine.bestLine.depth}` : 'Eval'}
                      status={engine.status}
                      bestLine={engine.bestLine}
                    />
                  </div>
                )}
                <Board
                  board={board}
                  orientation={orientation}
                  selectedSquare={selected}
                  legalTargets={legalTargets}
                  captureTargets={captureTargets}
                  lastMove={lastMove}
                  kingInCheck={kingInCheck}
                  animatingMove={animatingMove}
                  arrows={allArrows}
                  squareHighlights={squareHighlights}
                  arrowColor={arrowColor}
                  preMoveHighlights={
                    preMovesEnabled
                      ? [
                          ...preMoveQueue.map((m) => ({ from: m.from, to: m.to })),
                          ...(pendingPreMoveFrom
                            ? [{ from: pendingPreMoveFrom, to: pendingPreMoveFrom, pending: true }]
                            : []),
                        ]
                      : null
                  }
                  moveTagsByTo={moveTagsByTo}
                  onArrowDraw={onArrowDraw}
                  onArrowEraseAt={onArrowEraseAt}
                  onSquareRightClick={onSquareRightClick}
                  onClearPreMoves={onClearPreMoves}
                  hasPreMoves={preMoveQueue.length > 0 || pendingPreMoveFrom !== null}
                  onSquareClick={handleSquareClick}
                  onPieceDragStart={handlePieceDragStart}
                  onDragOverSquare={() => {}}
                  onDropOnSquare={handleDropOnSquare}
                  onDragEnd={handleDragEnd}
                  onAnimationDone={() => setAnimatingMove(null)}
                  onNavigateBack={onJumpBack}
                  onNavigateForward={onJumpForward}
                />
              </div>
              {showEvalBar && settings.evalBarPosition === 'bottom' && (
                <div className={`cc-eval-bar-wrap cc-eval-pos-${settings.evalBarPosition}`}>
                  <EvalBar
                    scoreCp={scoreCpWhite}
                    scoreMate={scoreMateWhite}
                    showText
                    orientation="horizontal"
                    position={settings.evalBarPosition}
                    title={engine.bestLine ? `Depth ${engine.bestLine.depth}` : 'Eval'}
                    status={engine.status}
                    bestLine={engine.bestLine}
                  />
                </div>
              )}
            </div>

            {/* Bottom player bar */}
            <div className="cc-player-strip bottom">
              <div
                className={`cc-player-name cc-player-${bottomSide === 'w' ? 'white' : 'black'}`}
              >
                <span className="cc-player-username">
                  {bottomSide === 'w'
                    ? lichessHeaders?.White ?? 'White'
                    : lichessHeaders?.Black ?? 'Black'}
                </span>
                <span className="cc-player-rating">
                  {bottomSide === 'w'
                    ? lichessHeaders?.whiteRating
                      ? `(${lichessHeaders.whiteRating})`
                      : ''
                    : lichessHeaders?.blackRating
                      ? `(${lichessHeaders.blackRating})`
                      : ''}
                </span>
                <CapturedRow captures={captures} side={bottomSide} />
              </div>
              {clockEnabled && (
                <ClockDisplay
                  side={bottomSide}
                  seconds={bottomSide === 'w' ? clock.whiteSeconds : clock.blackSeconds}
                  active={clock.running === bottomSide}
                  label={bottomSide === 'w' ? 'White' : 'Black'}
                />
              )}
            </div>

            {/* Status pill: turn / check / checkmate / draw */}
            <div
              className={`cc-status-pill${snapshot.inCheck ? ' check' : ''}`}
              data-status={statusText}
            >
              {statusText}
            </div>

            {/* Review analysis overlay */}
            {reviewing && moveClassifications.loading && (
              <div className="cc-board-overlay">
                <div className="cc-board-overlay-box">
                  <h2>Analyzing game</h2>
                  <p>
                    Classifying {moveClassifications.progress.done}/{moveClassifications.progress.total}
                  </p>
                  <button className="cc-cancel-btn" onClick={onExitReview}>Cancel</button>
                </div>
              </div>
            )}

           </div>

          {/* === Mobile-only bottom-of-page controls ===
              During a live game: ← → flip-board resign.
              After the game (and before the user opens review/analysis):
              Game Review | Analysis.  These are hidden on desktop. */}
          {isLivePlay && !isGameEnded && (
            <div className="cc-mobile-game-nav">
              <button
                type="button"
                className="cc-mobile-nav-btn"
                onClick={onJumpBack}
                disabled={viewPly <= 0}
                title="Previous move"
              >
                ‹
              </button>
              <button
                type="button"
                className="cc-mobile-nav-btn"
                onClick={onJumpForward}
                disabled={viewPly >= fullHistory.length}
                title="Next move"
              >
                ›
              </button>
              <button
                type="button"
                className="cc-mobile-nav-btn"
                onClick={onFlip}
                title="Flip board"
              >
                ⇅
              </button>
              {canResign && (
                <button
                  type="button"
                  className="cc-mobile-nav-btn"
                  onClick={onResign}
                  title="Resign"
                >
                  ⚑
                </button>
              )}
              {canOfferDraw && (
                <button
                  type="button"
                  className="cc-mobile-nav-btn"
                  onClick={onOfferDraw}
                  title="Offer draw"
                >
                  ½
                </button>
              )}
            </div>
          )}

          {isGameEnded && !isReviewMode && settings.gameMode !== 'analysis' && (
            <div className="cc-mobile-game-over-footer">
              <button
                type="button"
                className="cc-mobile-gameover-btn primary"
                onClick={onReview}
              >
                Game Review
              </button>
              <button
                type="button"
                className="cc-mobile-gameover-btn"
                onClick={onEnterAnalysis}
              >
                Analysis
              </button>
            </div>
          )}

          {/* === Right sidebar (grid column on desktop, stacked below
                 board on mobile when in review/analysis) === */}
          <aside
            className={`cc-sidebar${
              isGameEnded && (isReviewMode || settings.gameMode === 'analysis')
                ? ' cc-show'
                : ''
            }`}
          >
            {fullHistory.length > 0 ? (
              <>
                <div className="cc-arrow-toolbar">
                  <span className="cc-arrow-label">ARROW</span>
                  {(['green', 'red', 'yellow', 'blue'] as ArrowColor[]).map((c) => (
                    <button key={c} type="button" className={`cc-arrow-swatch cc-arrow-${c}${arrowColor === c ? ' selected' : ''}`} aria-label={`${c} arrow`} title={`${c[0].toUpperCase()}${c.slice(1)} arrow`} onClick={() => setArrowColor(c)} />
                  ))}
                  <button type="button" className="cc-arrow-clear" onClick={onClearArrows} disabled={arrows.length === 0} title="Clear all arrows (Esc)">Clear</button>
                </div>

                <div className="cc-sidebar-analysis">
                  <div className="cc-engine-status">{engineStatusText}</div>
                  {engine.status === 'error' && engine.error && (
                    <div className="cc-engine-error">{engine.error}</div>
                  )}
                </div>

                <div className="cc-sidebar-section cc-move-list">
                  <div className="cc-moves-nav">
                    <button className="cc-nav-btn" onClick={onJumpStart} disabled={viewPly <= 0} aria-label="Jump to start" title="Jump to start">⏮</button>
                    <button className="cc-nav-btn" onClick={onJumpBack} disabled={viewPly <= 0} aria-label="Step back" title="Step back (←)">◀</button>
                    <button className="cc-nav-btn" onClick={onJumpForward} disabled={viewPly >= fullHistory.length} aria-label="Step forward" title="Step forward (→)">▶</button>
                    <button className="cc-nav-btn" onClick={onJumpEnd} disabled={viewPly >= fullHistory.length} aria-label="Jump to end" title="Jump to end">⏭</button>
                  </div>
                  <MoveHistory history={fullHistory} sanMoves={moveHistorySANS} currentPly={viewPly} onJumpTo={onJumpTo} classifications={moveClassifications.classifications} enabledCategories={settings.reviewEnabledCategories} linesByPly={moveClassifications.linesByPly} perPlyEvals={analysisEvalsRef.current} currentEval={viewPly === 0 ? { cp: null, mate: null } : analysisEvalsRef.current.get(viewPly) ?? { cp: null, mate: null }} engineStatus={{ depth: engine.bestLine?.depth ?? 0, thinking: engine.status === 'thinking' }} />
                  {bestLinePv && bestLinePv.length > 0 && (
                    <div className="cc-engine-line">
                      <div className="cc-engine-line-label">Best line</div>
                      <div className="cc-engine-line-pv">{bestLinePv.join(' ')}</div>
                    </div>
                  )}
                </div>

                <div className="cc-sidebar-footer">
                  {isLivePlay && !isGameEnded && (
                    <div className="cc-game-actions">
                      {canResign && <button className="cc-action-btn" onClick={onResign}><span className="cc-action-icon">⚑</span> Resign</button>}
                      {canOfferDraw && <button className="cc-action-btn" onClick={onOfferDraw}>🤝 Offer Draw</button>}
                    </div>
                  )}

                  {isGameEnded && !isReviewMode && <button className="cc-review-btn" onClick={onReview}><span className="cc-action-icon">↻</span> Game Review</button>}
                  {isReviewMode && <button className="cc-review-btn" onClick={onExitReview}>Back to result</button>}

                  {preMovesEnabled && (queuedCount > 0 || pendingPreMoveFrom) && (
                    <div className="cc-premove-banner">
                      {queuedCount > 0 ? (
                        <span>Pre-move{queuedCount > 1 ? 's' : ''} queued{queuedCount > 1 ? ` (${queuedCount})` : ''}: {preMoveQueue.map((m) => `${m.from}→${m.to}`).join(', ')}{pendingPreMoveFrom && ` (+ ${pendingPreMoveFrom}→?)`} · right-click board to clear</span>
                      ) : (
                        <span>Pre-move from {pendingPreMoveFrom} — pick a destination (right-click to clear)</span>
                      )}
                    </div>
                  )}

                  {moveClassifications.loading && (
                    <div className="cc-premove-banner">
                      Analyzing {moveClassifications.progress.done}/{moveClassifications.progress.total}
                    </div>
                  )}
                  {(engine.status === 'error' || (settings.gameMode === 'computer' && engine.status === 'loading')) && (
                    <div className="cc-premove-banner cc-status-error">
                      {engine.error ?? 'Cloud eval unavailable'}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="cc-sidebar-empty">
                <div className="cc-empty">Open the menu to start a new game</div>
              </div>
            )}
          </aside>
        </div>
      </main>

      {/* === Hamburger menu overlay (New Game + Settings only) === */}
      {sidebarOpen && <div className="menu-backdrop" onClick={() => setSidebarOpen(false)} />}
      <div className={`menu-drawer ${sidebarOpen ? 'open' : ''}`}>
        <div className="menu-drawer-inner">
          <div className="cc-sidebar-landing">
            <div className="cc-landing-title">New Game</div>
            <div className="cc-landing-modes">
              <button className="cc-landing-btn" onClick={() => { setNewGameOpen(true); setSidebarOpen(false); }}>
                <span className="cc-landing-icon">👤</span>
                <span className="cc-landing-label">2 Players</span>
                <span className="cc-landing-hint">Play offline</span>
              </button>
              <button className="cc-landing-btn" onClick={() => { setNewGameOpen(true); setSidebarOpen(false); }}>
                <span className="cc-landing-icon">🤖</span>
                <span className="cc-landing-label">vs Computer</span>
                <span className="cc-landing-hint">Lichess AI</span>
              </button>
              <button className="cc-landing-btn" onClick={() => { setNewGameOpen(true); setSidebarOpen(false); }}>
                <span className="cc-landing-icon">📊</span>
                <span className="cc-landing-label">Analysis</span>
                <span className="cc-landing-hint">No clock, no opponent</span>
              </button>
              <button className="cc-landing-btn" onClick={() => { setNewGameOpen(true); setSidebarOpen(false); }}>
                <span className="cc-landing-icon">🌐</span>
                <span className="cc-landing-label">Online</span>
                <span className="cc-landing-hint">Play on Lichess</span>
              </button>
            </div>
            <div className="cc-landing-divider" />
            <button className="cc-landing-import" onClick={() => { setLichessOpen(true); setSidebarOpen(false); }}>
              <span className="icon-font-chess lichess" aria-hidden="true">🦊</span> Import
            </button>
            {getStoredToken() && (
              <button className="cc-landing-import" onClick={() => { setHistoryOpen(true); setSidebarOpen(false); }}>
                <span className="cc-landing-icon">📋</span> History
              </button>
            )}
            <div className="cc-landing-divider" />
            <button className="cc-landing-settings" onClick={() => { setSettingsOpen(true); setSidebarOpen(false); }}>
              <span className="cc-settings-icon">⚙</span> Settings
            </button>
          </div>
          <div className="cc-menu-version">{APP_VERSION}</div>
        </div>
      </div>
      {pendingPromotion && (
        <PromotionDialog
          color={pendingPromotion.color}
          onChoose={onChoosePromotion}
          onCancel={onCancelPromotion}
        />
      )}
      <GameHistory open={historyOpen} onClose={() => setHistoryOpen(false)} onSelect={onHistorySelect} />
      <SettingsPanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <NewGameDialog
        open={newGameOpen}
        onStart={onStartNewGame}
        onCancel={() => setNewGameOpen(false)}
      />
      <ImportDialog
        open={lichessOpen}
        onClose={() => setLichessOpen(false)}
        onSelect={onImportGame}
      />
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        moves={fullHistory}
        headers={lichessHeaders}
        currentPly={viewPly}
      />
      {resignPrompt && (
        <ConfirmDialog
          title="Resign this game?"
          message={
            resignPrompt.side === 'w'
              ? 'You will lose as White. Are you sure?'
              : 'You will lose as Black. Are you sure?'
          }
          confirmLabel="Resign"
          confirmClass="danger-action"
          onConfirm={confirmResign}
          onCancel={() => setResignPrompt(null)}
        />
      )}
      {leavePrompt && (
        <ConfirmDialog
          title={leavePrompt === 'live' ? 'Leave this game?' : 'Replace this game?'}
          message={
            leavePrompt === 'live'
              ? 'A game is in progress. Your move time will continue if you come back.'
              : 'Loading a new game will replace the current one.'
          }
          confirmLabel="Continue"
          confirmClass="danger-action"
          onConfirm={() => {
            setLeavePrompt(null);
            if (leavePrompt === 'live') {
              // user confirmed leaving a live game; do nothing else
            }
          }}
          onCancel={() => setLeavePrompt(null)}
        />
      )}
    </div>
  );
}

export default App;
