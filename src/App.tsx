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
import { CaptureGameDialog } from './components/CaptureGameDialog';
import { ConfirmDialog } from './components/ConfirmDialog';
import { GameHistory } from './components/GameHistory';
import { GameResultDialog } from './components/GameResultDialog';
import { ReviewPanel } from './components/ReviewPanel';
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
import { FONTS } from './settings/fonts';
import type { MoveTag } from './chess/classifier';
import { APP_VERSION } from './version';
import { loginWithLichess, clearAuth, getStoredToken, handleAuthCallback, fetchLichessProfile } from './api/lichessAuth';
import { createChallenge, createOpenChallenge, getMyUsername, makeBoardMove, resignGame, acceptChallenge, fetchOnlineGames, cancelChallenge, fetchOutgoingChallenges, fetchIncomingChallenges, fetchChallenge } from './api/lichessClient';
import { streamGameEvents } from './api/lichessBoard';
import { streamEvents } from './api/lichessEventStream';
import type { LichessGameFull, GameStateEvent } from './types/lichess';
import { WaitingDialog } from './components/WaitingDialog';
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
  rated?: boolean;
  joinUrl?: string;
}

type GameEndReason =
  | { kind: 'resign'; side: 'w' | 'b' }
  | { kind: 'checkmate'; side: 'w' | 'b' }
  | { kind: 'draw' }
  | null;

// ---------------- Pure helpers ----------------

import { Chess } from 'chess.js';

const game = new GameState();
const INITIAL_FEN = game.fen();

/** Convert a UCI principal variation (e.g. ["b7a8q", "c7c8q"]) into
 *  Standard Algebraic Notation (e.g. ["bxa8=Q+", "Rxc8"]).  The engine
 *  emits raw UCI; chess.com / Lichess style "Best line: Nxd5+" needs
 *  SAN.  We rebuild a `Chess` instance from the FEN, replay each move
 *  one by one, and grab the resulting SAN.  Falls back to the raw UCI
 *  string on any parse failure. */
function convertPvToSan(fen: string, pv: string[]): string[] {
  if (!pv || pv.length === 0) return [];
  const chess = new Chess(fen);
  const out: string[] = [];
  for (const uci of pv) {
    try {
      const move = chess.move(uci);
      if (move) {
        out.push(move.san);
      } else {
        out.push(uci);
      }
    } catch {
      out.push(uci);
    }
  }
  return out;
}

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
  const { emit, emitCheckmate } = useSound();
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
  /** Incremented on each game import to force re-trigger the review
   *  classification effect when a second game is imported while already
   *  in review mode. */
  const [reviewGeneration, setReviewGeneration] = useState(0);
  /** User-drawn arrows on the board (chess.com style). */
  const [arrows, setArrows] = useState<Arrow[]>([]);
  /** Single-square color highlights (right-click without drag). */
  const [squareHighlights, setSquareHighlights] = useState<Map<Square, ArrowColor>>(
    new Map(),
  );
  /** Currently selected arrow color for the next right-click drag. */
  const [arrowColor, setArrowColor] = useState<ArrowColor>('green');
  const [customColor, setCustomColor] = useState('#769b3f');
/** Lichess import dialog open/closed. */
const [lichessOpen, setLichessOpen] = useState(false);
/** Export dialog open/closed. */
const [exportOpen, setExportOpen] = useState(false);
/** Capture game video dialog open/closed. */
const [captureGameOpen, setCaptureGameOpen] = useState(false);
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
  /** Last game config (for rematch). */
  const lastGameConfigRef = useRef<GameConfig | null>(null);
  /** Show the game-result dialog (after a computer/online game ends). */
  const [showGameResult, setShowGameResult] = useState(false);
  /** Tracks which gameEndReason we've already shown the dialog for.
   *  Without this, the effect that shows the dialog re-triggers when
   *  the user clicks "Game Review" (which calls setShowGameResult(false)
   *  followed by setReviewing(true) / jumpToPly(0) — those re-renders
   *  flip the `!showGameResult` condition back to true and re-open
   *  the modal).  We key on the gameEndReason so a new game-end
   *  event re-shows the dialog, but dismissing it for the current
   *  event keeps it dismissed. */
  const shownGameResultFor = useRef<string | null>(null);
  /** Series score across rematches (e.g. { white: 2, black: 1, draws: 0 }). */
  const [seriesScore, setSeriesScore] = useState({ white: 0, black: 0, draws: 0 });
  /** Which sidebar tab is active: move list or review summary. */
  const [sidebarTab, setSidebarTab] = useState<'moves' | 'review'>('moves');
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
  const [onlinePlayerColor, setOnlinePlayerColor] = useState<'w' | 'b' | null>(null);
  const [onlineWaiting, setOnlineWaiting] = useState(false);
  const [lichessUsername, setLichessUsername] = useState<string | null>(null);
  const [onlinePlayerNames, setOnlinePlayerNames] = useState<{ white: string; whiteRating?: number; black: string; blackRating?: number } | null>(null);
  const [onlineConnected, setOnlineConnected] = useState(false);
  const lichessUsernameRef = useRef<string | null>(null);
  lichessUsernameRef.current = lichessUsername;
  const onlineTimeConfigRef = useRef<{ limit: number; increment: number }>({ limit: 0, increment: 0 });
  const onlineRatedRef = useRef(false);
  const onlineAbortRef = useRef<AbortController | null>(null);
  const onlineChallengeAbortedRef = useRef(false);
  const onlineGameIdRef = useRef<string | null>(null);
  const onlineStreamRef = useRef<AbortController | null>(null);
  const onlineOpponentNameRef = useRef<string | null>(null);
  onlineOpponentNameRef.current = onlineOpponentName;
  const onlineJoiningRef = useRef(false);
  // Keep ref in sync with state.
  onlineGameIdRef.current = onlineGameId;
  const onlineEventStreamRef = useRef<AbortController | null>(null);
  const onlineSeekingRef = useRef(false);
  const onlinePollTimerRef = useRef<any>(null);
  const openChallengeIdRef = useRef<string | null>(null);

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
  const moveClassifications = useMoveClassification({
    history: fullHistory,
    viewPly,
    enabled: reviewing,
    lineCount: settings.showAnalysisLines ? settings.analysisLineCount : 1,
    depth: settings.engineDepth,
    deepAnalysis: settings.deepAnalysis,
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewing, reviewGeneration]);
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
  // piece's NEW position — chess.com style).  Respects the user's
  // enabled-categories setting so unchecked tags don't appear on
  // the board.
  const moveTagsByTo = useMemo(() => {
    const out = new Map<Square, { tag: MoveTag; label: string }>();
    if (viewPly <= 0) return out;
    if (viewPly > fullHistory.length) return out;
    const c = moveClassifications.classifications[viewPly - 1];
    if (!c) return out;
    if (c.classification.tag === '?') return out;
    if (!settings.reviewEnabledCategories.includes(c.classification.tag)) return out;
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
  }, [viewPly, fullHistory, moveClassifications.classifications, settings.reviewEnabledCategories]);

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

  // -------- Font --------
  // Apply the user's chosen font family to the root element so the
  // entire UI inherits it.  Also inject a <link> tag for web fonts
  // (Google Fonts) so the browser actually loads the font file.
  useEffect(() => {
    const root = document.documentElement;
    if (settings.fontFamily) {
      root.style.setProperty('--cc-font-family', settings.fontFamily);
    } else {
      root.style.removeProperty('--cc-font-family');
    }
    // Inject Google Fonts link for the selected font, if any.
    // Look up the font by its CSS stack — match the first quoted
    // family name against our font list.  If the font is a system
    // font, there's no URL to inject.
    const m = settings.fontFamily.match(/^["']([^"']+)["']/);
    const familyName = m ? m[1] : '';
    const font = FONTS.find((f) => f.stack.includes(`"${familyName}"`));
    const url = font?.url;
    let link = document.getElementById('cc-font-link') as HTMLLinkElement | null;
    if (url) {
      if (!link) {
        link = document.createElement('link');
        link.id = 'cc-font-link';
        link.rel = 'stylesheet';
        document.head.appendChild(link);
      }
      if (link.href !== url) link.href = url;
    } else if (link) {
      link.remove();
    }
  }, [settings.fontFamily]);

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

  // Ref to the board column.  Used by the dynamic-sizing effect
  // below to measure available height and shrink the board to fit.
  const boardColumnRef = useRef<HTMLDivElement | null>(null);

  // Dynamic board size (px).  Calculated from the column's available
  // height vs. width: the board is the largest square that fits in
  // the column without overflow.  This replaces the old static
  // `min(100%, calc(100dvh - 56px - 220px))` heuristic, which
  // underestimated the chrome (move strip + player strips + bottom
  // controls + status pill + frame padding) and let the board
  // overflow the viewport on short screens.
  //
  // Chrome calculation walks both the column's direct children AND
  // the .cc-board-container's children (except the board frame
  // itself) so that all the stacked elements — move strip, player
  // strips, bottom controls, status pill — are accounted for.
  const [boardSize, setBoardSize] = useState<number | null>(null);
  useEffect(() => {
    const el = boardColumnRef.current;
    if (!el) return;
    const measureEl = (node: HTMLElement): number => {
      const cs = getComputedStyle(node);
      const mt = parseFloat(cs.marginTop) || 0;
      const mb = parseFloat(cs.marginBottom) || 0;
      return node.offsetHeight + mt + mb;
    };
    const calc = () => {
      const columnRect = el.getBoundingClientRect();
      const columnWidth = columnRect.width;
      // Sum chrome: all children of the column EXCEPT the
      // .cc-board-container (which is what we're sizing), PLUS all
      // children of the container EXCEPT the .cc-board-frame (which
      // is square and whose height equals the board size we compute).
      let chrome = 0;
      for (const child of Array.from(el.children) as HTMLElement[]) {
        if (child.classList.contains('cc-board-container')) {
          // Recurse into the container: measure its non-frame children.
          for (const inner of Array.from(child.children) as HTMLElement[]) {
            if (inner.classList.contains('cc-board-frame')) continue;
            chrome += measureEl(inner);
          }
          // Add the container's own padding (none currently, but safe).
          const ccs = getComputedStyle(child);
          chrome += (parseFloat(ccs.paddingTop) || 0) + (parseFloat(ccs.paddingBottom) || 0);
          // Add the container's gap * (number of children - 1).
          const innerGap = parseFloat(ccs.rowGap || ccs.gap) || 0;
          if (child.children.length > 1) chrome += innerGap * (child.children.length - 1);
        } else {
          chrome += measureEl(child);
        }
      }
      const cs = getComputedStyle(el);
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      chrome += pt + pb;
      // The gap between the column's flex children.
      const rowGap = parseFloat(cs.rowGap || cs.gap) || 0;
      const flexChildCount = el.children.length;
      if (flexChildCount > 1) chrome += rowGap * (flexChildCount - 1);
      const available = columnRect.height - chrome;
      const size = Math.max(0, Math.min(columnWidth, available));
      // Clamp to a reasonable minimum so the board is always usable
      // but never larger than what fits.
      setBoardSize(size > 0 ? Math.max(160, size) : null);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    // Also observe the window so font-load / zoom changes recalc.
    window.addEventListener('resize', calc);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', calc);
    };
  }, []);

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
      const nextSnap = g.snapshot();
      if (nextSnap.isCheckmate) {
        // Checkmate: the checkmate sting + the side-aware result
        // (victory for the side that just moved, defeat for the
        // side that was mated).  emitCheckmate schedules the side
        // result after a 700ms delay so the checkmate sting finishes
        // first.  No move/capture/castle sting — the checkmate
        // sound replaces it (chess.com behavior).
        const winner = result.color; // side that just moved
        emitCheckmate(winner);
        setGameEndReason({ kind: 'checkmate', side: winner });
      } else if (nextSnap.isStalemate || nextSnap.isDraw) {
        emit({ type: 'draw' });
        if (nextSnap.isStalemate) setGameEndReason({ kind: 'draw' });
      } else if (nextSnap.inCheck) {
        // Check: only the check sting, NOT the move sting
        // (chess.com behavior — a checking move is more
        // noteworthy than a quiet move, so we skip the move sound
        // and let the check sound be the only cue).
        emit({ type: 'check' });
      } else {
        // Quiet move: play the appropriate move sting.
        if (result.isCastle) emit({ type: 'castle', move: result });
        else if (result.isCapture) emit({ type: 'capture', move: result });
        else emit({ type: 'move', move: result });
      }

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
    if (settings.gameMode === 'online') {
      if (onlineWaiting || onlinePlayerColor === null) return false; // waiting for game to start
      if (snapshot.turn !== onlinePlayerColor) return false; // opponent's turn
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
    setShowGameResult(false);
    setSidebarTab('moves');
    setOnlinePlayerColor(null);
    setOnlineWaiting(false);
    setOnlineConnected(false);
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

  const onStartNewGame = (config: GameConfig, keepSeriesScore = false) => {
    lastGameConfigRef.current = config;
    if (!keepSeriesScore) setSeriesScore({ white: 0, black: 0, draws: 0 });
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
      onlineSeekingRef.current = false;
      const total = config.timeMin * 60 + config.timeSec;
      onlineTimeConfigRef.current = { limit: total, increment: config.increment };
      onlineRatedRef.current = config.rated ?? false;

      const joinUrl = config.joinUrl?.trim();
      if (joinUrl) {
        // Join an existing challenge by URL
        const match = joinUrl.match(/lichess\.org\/(\w+)/);
        const parsedId = match?.[1];
        if (parsedId) {
          (async () => {
            console.info('Joining challenge from URL:', parsedId);
            let result = await acceptChallenge(parsedId);
            if (!result.ok) {
              result = await acceptChallenge(parsedId, 'white');
            }
            if (result.ok) {
              console.info('Accepted challenge from URL:', parsedId, 'gameId:', result.gameId);
              openChallengeIdRef.current = parsedId;
              onlineJoiningRef.current = true;
              // For open challenges, Lichess creates a NEW game after someone joins
              // We need to wait for the event stream to receive gameStart with the new game ID
              // OR poll for the game to appear
              setOnlineGameId('__pending__');
            } else {
              console.error('Failed to accept challenge from URL');
              setOnlineGameId(null);
            }
          })();
        } else {
          console.error('Could not parse game/challenge ID from URL:', joinUrl);
          setOnlineGameId(null);
        }
      } else {
        setOnlineGameId('__pending__');
      }
    }

    if (isPlayMode(config.mode)) {
      const totalSeconds = config.timeMin * 60 + config.timeSec;
      if (totalSeconds > 0 || config.increment > 0) {
        clock.reset({ initialSeconds: totalSeconds, incrementSeconds: config.increment });
        // Don't start the local clock if we're in online mode and waiting for opponent
        if (config.mode === 'online') {
          setClockEnabled(false);
        } else {
          setClockEnabled(true);
          clock.switchTo('w');
        }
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

// -------- Online game effect (retry stream on 404) --------
  useEffect(() => {
    // Skip if already connected
    if (onlineConnected) return;
    
    const token = getStoredToken();
    if (!token) return;

    // Only connect when we have the actual game ID (not __pending__)
    // The event stream / polling will detect the game and set onlineGameId
    if (onlineGameId === '__pending__') return;

    // The creation effect's cleanup may have set this 'true' — reset so
    // our retry loop can actually connect.
    onlineChallengeAbortedRef.current = false;

    let retryTimer: any;
    let currentAbort: AbortController | null = null;
    setOnlineWaiting(true);

    const onGameFull = (data: LichessGameFull) => {
      console.info('Lichess gameFull received', data.id, data);
      setOnlineWaiting(false);
      setOnlineConnected(true);
      try {
        if (data.clock && data.state) {
          const inc = data.clock.increment ?? 0;
          const wtime = data.state.wtime ?? 0;
          const btime = data.state.btime ?? 0;
          const whiteSeconds = Math.round(wtime / 1000);
          const blackSeconds = Math.round(btime / 1000);
          const activeSide = data.state.moves
            ? data.state.moves.split(' ').filter(Boolean).length % 2 === 0 ? 'w' : 'b'
            : 'w';
          clock.reset({ initialSeconds: Math.max(whiteSeconds, blackSeconds), incrementSeconds: inc / 1000 });
          clock.setTimes(whiteSeconds, blackSeconds);
          setClockEnabled(true);
          // Start clock only if game has started (moves made or status 'started')
          if (data.state.moves || data.state.status === 'started') {
            clock.switchTo(activeSide);
          }
        }

        // Determine player color synchronously via refs and set orientation (player's side at bottom)
        const myName = lichessUsernameRef.current;
        const oppName = onlineOpponentNameRef.current;
        if (oppName && data.white.name === oppName) {
          setOnlinePlayerColor('b');
          setOrientation('b');
        } else if (oppName && data.black.name === oppName) {
          setOnlinePlayerColor('w');
          setOrientation('w');
        } else if (myName && data.white.name === myName) {
          setOnlinePlayerColor('w');
          setOrientation('w');
        } else if (myName && data.black.name === myName) {
          setOnlinePlayerColor('b');
          setOrientation('b');
        } else {
          // Async fallback: try fetching username
          getMyUsername().then((name) => {
            if (name === data.white.name) { setOnlinePlayerColor('w'); setOrientation('w'); }
            else if (name === data.black.name) { setOnlinePlayerColor('b'); setOrientation('b'); }
          });
        }

        // Store player names for display
        setOnlinePlayerNames({
          white: data.white?.name ?? 'White',
          whiteRating: data.white?.rating,
          black: data.black?.name ?? 'Black',
          blackRating: data.black?.rating,
        });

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
        onlineJoiningRef.current = false;
      } catch (err) {
        console.error('Error handling gameFull', err);
        setOnlineGameId(data.id);
      }
    };

    const onGameState = (data: GameStateEvent) => {
      if (!data.moves) return;
      if (onlineWaiting) setOnlineWaiting(false);
      // Update clock from event data
      if (data.wtime != null && data.btime != null) {
        const wsec = Math.round(data.wtime / 1000);
        const bsec = Math.round(data.btime / 1000);
        clock.setTimes(wsec, bsec);
        const activeSide = data.moves
          ? data.moves.split(' ').filter(Boolean).length % 2 === 0 ? 'w' : 'b'
          : 'w';
        clock.switchTo(activeSide);
      }
      const g = new GameState();
      const moveList = data.moves.split(' ');
      for (const uci of moveList) {
        try { g.moveUci(uci); } catch { break; }
      }
      setFen(g.fen());
      setFullHistory(g.history());
      setViewPly(g.history().length);
      if (data.winner) {
        setGameEndReason({ kind: 'checkmate', side: data.winner === 'white' ? 'w' : 'b' });
      } else if (data.status === 'draw' || data.status === 'stalemate') {
        setGameEndReason({ kind: 'draw' });
      }
    };

    const tryConnect = () => {
      if (onlineChallengeAbortedRef.current) return;

      const abort = streamGameEvents(
        onlineGameId,
        (data) => {
          onGameFull(data);
        },
        onGameState,
        (err) => {
          if (onlineChallengeAbortedRef.current) return;
          if (err.message.includes('404')) {
            // Game not started yet — retry
            retryTimer = setTimeout(tryConnect, 2000);
          } else {
            console.error('Game stream error:', err);
            setOnlineWaiting(false);
            setOnlineGameId(null);
          }
        },
      );
      onlineStreamRef.current = abort;
    };

    tryConnect();

    return () => {
      clearTimeout(retryTimer);
      setOnlineConnected(false);
      if (onlineStreamRef.current) {
        onlineStreamRef.current.abort();
        onlineStreamRef.current = null;
      }
      if (!onlineChallengeAbortedRef.current) {
        setOnlineWaiting(false);
      }
    };
  }, [onlineGameId, openChallengeIdRef.current]);

  // -------- Event stream effect: detect gameStart for seek + direct challenges --------
  useEffect(() => {
    console.info('Event stream effect: onlineGameId =', onlineGameId, 'onlineJoiningRef =', onlineJoiningRef.current, 'onlineConnected =', onlineConnected);
    
    // Run event stream if:
    // 1. onlineGameId is __pending__ (waiting for game to start)
    // 2. We're joining a challenge via URL and game stream hasn't connected yet
    if (onlineGameId !== '__pending__' && (!onlineJoiningRef.current || onlineConnected)) {
      console.info('Event stream effect: Cleaning up (gameId is not __pending__ and not joining)');
      if (onlineEventStreamRef.current) {
        onlineEventStreamRef.current.abort();
        onlineEventStreamRef.current = null;
      }
      return;
    }

    const token = getStoredToken();
    console.info('Event stream effect: Got token?', !!token);
    if (!token) {
      console.error('Event stream effect: No token, aborting');
      return;
    }

    console.info('Starting Lichess event stream');
    const controller = streamEvents(
      (info) => {
        console.info('✅ App.tsx: Event stream callback fired! gameStart detected', info);
        onlineSeekingRef.current = false;
        setOnlineGameId(info.gameId);
      },
      (err) => {
        if (err.message.includes('403')) {
          console.warn('Event stream: 403 (token may lack challenge:read scope)');
        } else {
          console.error('Event stream error callback:', err);
        }
      },
    );
    onlineEventStreamRef.current = controller;

    return () => {
      console.info('Event stream effect cleanup: Aborting stream');
      controller.abort();
      onlineEventStreamRef.current = null;
    };
  }, [onlineGameId, onlineJoiningRef.current, onlineConnected]);

  // -------- Polling fallback for seek (when event stream unavailable) --------
  useEffect(() => {
    console.info('Polling effect: onlineGameId =', onlineGameId);
    if (onlineGameId !== '__pending__') {
      console.info('Polling effect: Cleanup (gameId is not __pending__)');
      return;
    }

    console.info('Polling effect: Starting polling loop');

    const knownGameIds = new Set<string>();
    const knownChallengeIds = new Set<string>();

    const poll = async () => {
      console.info('Polling: Poll tick started');
      if (onlineGameId !== '__pending__') {
        console.info('Polling: Stopping (gameId changed)');
        return;
      }
      
      try {
        // First check for new games that have started
        console.info('Polling: Calling fetchOnlineGames...');
        const games = await fetchOnlineGames();
        console.debug('Polling: fetchOnlineGames returned:', games.map(g => ({ id: g.id, status: g.status })));
        const newGame = games.find(g => !knownGameIds.has(g.id));
        if (newGame) {
          console.info('✅ Polling fallback detected new online game:', newGame.id);
          setOnlineGameId(newGame.id);
          return;
        }
        games.forEach(g => knownGameIds.add(g.id));
        
        // Also check outgoing challenges in case someone joined an open challenge
        // but the event stream hasn't detected gameStart yet
        console.info('Polling: Calling fetchOutgoingChallenges...');
        const challenges = await fetchOutgoingChallenges();
        console.debug('Polling: fetchOutgoingChallenges returned:', challenges.map(c => ({ 
          id: c.id, 
          status: c.status,
          speed: c.speed,
          gameId: c.gameId,
        })));
        const outgoingChallenge = challenges.find(c => c.id === openChallengeIdRef.current);
        if (outgoingChallenge) {
          knownChallengeIds.add(outgoingChallenge.id);
          console.info('Polling: Found open challenge:', {
            id: outgoingChallenge.id,
            status: outgoingChallenge.status,
            gameId: outgoingChallenge.gameId,
          });
          
          // If the challenge has a gameId field, use that
          if (outgoingChallenge.gameId && outgoingChallenge.gameId !== outgoingChallenge.id) {
            console.info('✅ Polling: Challenge has gameId, using that:', outgoingChallenge.gameId);
            setOnlineGameId(outgoingChallenge.gameId);
            return;
          }
          
          // If challenge status changed to something other than 'created', it's been accepted
          if (outgoingChallenge.status !== 'created') {
            console.info('✅ Polling: Challenge accepted! Status changed to:', outgoingChallenge.status);
            // Use the challenge ID as game ID (they're the same for open challenges)
            setOnlineGameId(outgoingChallenge.id);
            return;
          }
        }
        
        // Also check incoming challenges for accepted open challenges
        console.info('Polling: Calling fetchIncomingChallenges...');
        const incomingChallenges = await fetchIncomingChallenges();
        console.debug('Polling: fetchIncomingChallenges returned:', incomingChallenges.map(c => ({
          id: c.id,
          status: c.status,
          gameId: c.gameId,
        })));
        const incomingChallenge = incomingChallenges.find(c => c.id === openChallengeIdRef.current);
        if (incomingChallenge) {
          console.info('Polling: Found incoming challenge:', {
            id: incomingChallenge.id,
            status: incomingChallenge.status,
            gameId: incomingChallenge.gameId,
          });
          
          // If the challenge has a gameId field, use that
          if (incomingChallenge.gameId && incomingChallenge.gameId !== incomingChallenge.id) {
            console.info('✅ Polling: Incoming challenge has gameId, using that:', incomingChallenge.gameId);
            setOnlineGameId(incomingChallenge.gameId);
            return;
          }
          
          // If challenge status changed to something other than 'created', it's been accepted
          if (incomingChallenge.status !== 'created') {
            console.info('✅ Polling: Incoming challenge accepted! Status changed to:', incomingChallenge.status);
            // Use the challenge ID as game ID (they're the same for open challenges)
            setOnlineGameId(incomingChallenge.id);
            return;
          }
        }
        
        // Also try fetching the specific challenge to check if it has a gameId
        // Works for both join and create flows
        if (openChallengeIdRef.current) {
          console.info('Polling: Fetching specific challenge for gameId:', openChallengeIdRef.current);
          const challenge = await fetchChallenge(openChallengeIdRef.current);
          if (challenge) {
            console.info('Polling: Challenge data:', {
              id: challenge.id,
              status: challenge.status,
              gameId: challenge.gameId,
            });
            
            // If the challenge has a gameId field, use that
            if (challenge.gameId && challenge.gameId !== challenge.id) {
              console.info('✅ Polling: Challenge has gameId, using that:', challenge.gameId);
              setOnlineGameId(challenge.gameId);
              return;
            }
            
            // If challenge status changed to something other than 'created', it's been accepted
            if (challenge.status !== 'created') {
              console.info('✅ Polling: Challenge accepted! Status changed to:', challenge.status);
              setOnlineGameId(challenge.id);
              return;
            }
          }
        }
        
        console.info('Polling: No changes, scheduling next poll in 1s');
      } catch (err) {
        console.error('Polling: Error during poll:', err);
      }
      
      onlinePollTimerRef.current = setTimeout(poll, 1000);
    };

    console.info('Polling: Scheduling first poll in 1s');
    onlinePollTimerRef.current = setTimeout(poll, 1000);

    return () => {
      console.info('Polling: Cleanup');
      if (onlinePollTimerRef.current) {
        clearTimeout(onlinePollTimerRef.current);
        onlinePollTimerRef.current = null;
      }
    };
  }, [onlineGameId]);

  // -------- Effect to create challenge / seek when online game starts --------
  // Triggered by setting onlineGameId = '__pending__' in onStartNewGame.
  useEffect(() => {
    if (onlineGameId !== '__pending__') return;

    const token = getStoredToken();
    if (!token) return;

    onlineChallengeAbortedRef.current = false;

    (async () => {
      const tc = onlineTimeConfigRef.current;
      const clockLimit = tc.limit > 0 ? tc.limit : undefined;
      const clockIncrement = tc.increment > 0 ? tc.increment : undefined;
      const isRated = onlineRatedRef.current;

      if (onlineOpponentName) {
        // Direct challenge to a named opponent
        const result = await createChallenge(onlineOpponentName, {
          rated: isRated,
          clockLimit: clockLimit ? Math.round(clockLimit) : undefined,
          clockIncrement: clockIncrement || undefined,
          color: 'random',
        });

        if (onlineChallengeAbortedRef.current || !result) {
          if (!result) {
            console.error('Failed to create challenge');
            setOnlineGameId(null);
          }
          return;
        }

        const lichessUrl = `https://lichess.org/${result.id}`;
        console.info('Created challenge on Lichess:', lichessUrl, result);
        setOnlineGameId(result.id);
      } else if (onlineJoiningRef.current) {
        // Joining an existing challenge via URL — don't create a new one.
        // The event stream / polling will detect gameStart and update
        // onlineGameId to the actual game ID.
        console.info('Joining existing challenge, skipping creation');
        onlineJoiningRef.current = false;
      } else {
        // Open challenge — wait for someone to join via the share URL.
        // Keep onlineGameId as __pending__ so the event stream keeps running
        // and can detect gameStart (which provides the actual game ID).
        // The polling fallback also watches for new games via fetchOnlineGames().
        const result = await createOpenChallenge({
          rated: isRated,
          clockLimit: clockLimit ? Math.round(clockLimit) : undefined,
          clockIncrement: clockIncrement || undefined,
          color: 'random',
        });

        if (onlineChallengeAbortedRef.current || !result) {
          if (!result) {
            console.error('Failed to create open challenge');
            setOnlineGameId(null);
          }
          return;
        }

        const shareUrl = result.url || `https://lichess.org/${result.id}`;
        console.info('Open challenge created — share link:', shareUrl);
        openChallengeIdRef.current = result.id;
        setOnlineGameId('__pending__');
        setOnlineWaiting(true);
      }
    })();

    return () => { onlineChallengeAbortedRef.current = true; };
  }, [onlineGameId, onlineOpponentName]);

  // -------- Fetch Lichess username when signed in --------
  useEffect(() => {
    const token = getStoredToken();
    if (token) {
      getMyUsername().then((name) => setLichessUsername(name));
    } else {
      setLichessUsername(null);
    }
  }, [sidebarOpen]); // re-fetch when menu opens

  // Handle OAuth callback (code exchange) on mount
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('code') && params.has('state')) {
      (async () => {
        const token = await handleAuthCallback();
        if (token) {
          const profile = await fetchLichessProfile(token);
          if (profile?.username) {
            setLichessUsername(profile.username);
          }
          // Clean URL parameters
          window.history.replaceState({}, '', window.location.pathname);
        }
      })();
    }
  }, []);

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
    // Derive gameEndReason from the PGN Result tag so the review tab
    // and other game-end UI work for imported games.  isReviewMode
    // is gated on `isGameEnded` (line below), which checks
    // `gameEndReason || snapshot.isGameOver`.  For an imported game
    // the chess.js snapshot reports the position as "over" only when
    // it ends in checkmate/stalemate — for resignations or time
    // forfeits the position is just the last played FEN, which is
    // NOT isGameOver.  So we synthesize a gameEndReason from the
    // Result tag ("1-0" / "0-1" → checkmate for the winning side,
    // "1/2-1/2" → draw, "*" → leave it null).
    const pgnResult = imported.headers?.Result;
    if (pgnResult === '1-0') {
      setGameEndReason({ kind: 'checkmate', side: 'w' });
    } else if (pgnResult === '0-1') {
      setGameEndReason({ kind: 'checkmate', side: 'b' });
    } else if (pgnResult === '1/2-1/2') {
      setGameEndReason({ kind: 'draw' });
    } else {
      setGameEndReason(null);
    }
    setDrawOffer(null);
    // Cancel any existing review pass so a new one starts fresh.
    cancelReviewRef.current();
    setReviewGeneration((g) => g + 1);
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
    // Clamp to valid range so out-of-bounds navigation (e.g. pressing
    // → past the end of the game, or ← before the start) is a no-op
    // rather than replaying the first/last move's sound.
    const clamped = Math.max(0, Math.min(ply, fullHistory.length));
    // No-op if we're already at the target ply — this prevents the
    // "sound plays after game ends when pressing arrow keys" bug
    // (and the symmetric one at the start of the game).
    if (clamped === viewPly) return;
    if (clamped === 0) {
      game.reset();
      setFen(INITIAL_FEN);
      setViewPly(0);
      setLastMove(null);
      setSelected(null);
      return;
    }
    game.reset();
    for (let i = 0; i < clamped && i < fullHistory.length; i++) {
      game.moveSan(fullHistory[i]);
    }
    setFen(game.fen());
    setViewPly(clamped);
    if (clamped > 0) {
      const moves = game.historyVerbose();
      const m = moves[moves.length - 1];
      setLastMove(m ? { from: m.from as Square, to: m.to as Square } : null);
      // Play the move's sound effect so the user hears the moves
      // as they scrub through the game in review / analysis.  Only
      // emit a sound if the move actually produced a position change
      // (m exists) — otherwise stay silent.
      if (m) {
        const isCastle =
          (m.flags as string).includes('k') || (m.flags as string).includes('q');
        if (isCastle) emit({ type: 'castle', move: m });
        else if (m.captured) emit({ type: 'capture', move: m });
        else emit({ type: 'move', move: m });
        // Also play check / checkmate if the position after this
        // move is in check.  We don't replay the side result
        // (victory/defeat) on navigation — only on the live move
        // that actually ended the game.
        if (game.inCheck()) {
          if (game.isCheckmate()) emit({ type: 'checkmate' });
          else emit({ type: 'check' });
        }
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

  // Update series score when a game ends (checkmate / resignation / draw).
  useEffect(() => {
    if (!gameEndReason) return;
    if (settings.gameMode !== 'computer' && settings.gameMode !== 'online' && settings.gameMode !== 'local') return;
    let winner: 'w' | 'b' | null = null;
    if (gameEndReason.kind === 'checkmate') winner = gameEndReason.side;
    else if (gameEndReason.kind === 'resign') winner = gameEndReason.side === 'w' ? 'b' : 'w';
    setSeriesScore((prev) => {
      if (winner === 'w') return { ...prev, white: prev.white + 1 };
      if (winner === 'b') return { ...prev, black: prev.black + 1 };
      return { ...prev, draws: prev.draws + 1 };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameEndReason]);

  // Show the game-result dialog when a computer/online game ends.
  // We key on gameEndReason (not showGameResult) so that dismissing
  // the dialog — which flips showGameResult to false — doesn't
  // immediately re-open it on the next render.  A new game-end
  // event produces a new gameEndReason object, which re-triggers
  // the effect and re-shows the dialog.
  useEffect(() => {
    if (!isGameEnded) {
      shownGameResultFor.current = null;
      return;
    }
    if (settings.gameMode !== 'computer' && settings.gameMode !== 'online') return;
    if (!gameEndReason) return;
    const key = JSON.stringify(gameEndReason);
    if (shownGameResultFor.current === key) return;
    shownGameResultFor.current = key;
    setShowGameResult(true);
  }, [isGameEnded, settings.gameMode, gameEndReason]);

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
    };

    const step = (key: string) => {
      const n = navRef.current;
      if (key === 'ArrowLeft' || key === 'ArrowDown') {
        // Going back: jumpToPly handles the move sound (it plays
        // the sound of the move at the target ply only if the ply
        // actually changes — so pressing ← at the start of the
        // game is silent).  We no longer emit sounds here because
        // that caused a doubled sound (one from here, one from
        // jumpToPly) and also played sounds at the start/end
        // boundaries when the position didn't actually change.
        n.onJumpBack();
      } else if (key === 'ArrowRight' || key === 'ArrowUp') {
        // Going forward: same as above — jumpToPly owns the sound.
        n.onJumpForward();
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
  // Enter analysis mode and close the game-result dialog.
  const onAnalyseFromResult = () => {
    setShowGameResult(false);
    onEnterAnalysis();
  };
  // Close the game-result dialog → auto-enters analysis mode.
  const onCloseGameResult = () => {
    setShowGameResult(false);
    onEnterAnalysis();
  };
  // Rematch: start a new game with the same config.
  const onRematch = () => {
    setShowGameResult(false);
    if (lastGameConfigRef.current) {
      onStartNewGame(lastGameConfigRef.current, true);
    }
  };
  // Cancel a pending online-challenge (waiting for opponent).
  const onCancelChallenge = useCallback(() => {
    onlineChallengeAbortedRef.current = true;
    setOnlineConnected(false);
    onlineSeekingRef.current = false;
    if (onlineStreamRef.current) {
      onlineStreamRef.current.abort();
      onlineStreamRef.current = null;
    }
    if (onlineEventStreamRef.current) {
      onlineEventStreamRef.current.abort();
      onlineEventStreamRef.current = null;
    }
    if (onlinePollTimerRef.current) {
      clearTimeout(onlinePollTimerRef.current);
      onlinePollTimerRef.current = null;
    }
    if (openChallengeIdRef.current) {
      cancelChallenge(openChallengeIdRef.current);
      openChallengeIdRef.current = null;
    }
    setOnlineGameId(null);
    resetGame();
    setNewGameOpen(true);
  }, []);
  const onNewOpponent = useCallback(() => {
    onCancelChallenge();
  }, [onCancelChallenge]);
  // Review from the game-result dialog.
  const onReviewFromResult = () => {
    setShowGameResult(false);
    onReview();
  };
  // Result text for the game-result dialog.
  const gameResultText = (() => {
    if (gameEndReason?.kind === 'draw') return 'Draw';
    if (gameEndReason?.kind === 'checkmate') {
      return gameEndReason.side === 'w' ? 'White wins by checkmate' : 'Black wins by checkmate';
    }
    if (gameEndReason?.kind === 'resign') {
      return gameEndReason.side === 'w' ? 'Black wins by resignation' : 'White wins by resignation';
    }
    if (clockEnabled && clock.winner) {
      return clock.winner === 'w' ? 'White wins on time' : 'Black wins on time';
    }
    return 'Game over';
  })();
  // Show the game-result dialog after a computer/online game ends.
  const showGameResultNow = showGameResult && isGameEnded && (settings.gameMode === 'computer' || settings.gameMode === 'online');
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

  // Only force the eval bar to 100% for checkmate when viewing the final
  // position.  During review / ply-navigation the live engine's eval
  // should be shown instead so the user sees how the position evolved.
  const evalBarGameEndReason: GameEndReason =
    viewPly === fullHistory.length ? gameEndReason : null;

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
          {/* Toolbar actions: visible when NOT actively playing a game.
              "Actively playing" = live mode + game in progress + not
              yet ended.  When the persisted mode is 'computer' but the
              board is empty (fullHistory.length === 0), the human
              hasn't started a new game yet — show the buttons. */}
          {(!isLivePlay || isGameEnded || fullHistory.length === 0) && (
            <button className="cc-topbar-btn" onClick={() => setNewGameOpen(true)}>New Game</button>
          )}
          {(!isLivePlay || isGameEnded || fullHistory.length === 0) && (
            <button className="cc-topbar-btn" onClick={() => setExportOpen(true)} title="Export game as PGN or FEN">
              Export
            </button>
          )}
          {(!isLivePlay || isGameEnded || fullHistory.length === 0) && (
            <button className="cc-topbar-btn" onClick={() => setLichessOpen(true)} title="Import a game from Lichess, PGN, or FEN">
              <span className="icon-font-chess lichess" aria-hidden="true">🦊</span> Import
            </button>
          )}
          {getStoredToken() ? (
            <span className="cc-topbar-account">
              <span className="cc-topbar-username">{lichessUsername ?? 'Lichess'}</span>
              <button className="cc-topbar-btn cc-topbar-logout" onClick={() => { clearAuth(); setLichessUsername(null); }} title="Log out">Log out</button>
            </span>
          ) : (
            <button className="cc-topbar-btn cc-topbar-login" onClick={() => loginWithLichess()}>Sign in</button>
          )}
          <button className="cc-topbar-btn" onClick={() => setSettingsOpen(true)} title="Settings">
            ⚙ Settings
          </button>
          <button className="cc-icon-btn" onClick={() => window.location.reload()} title="Home (reload page)">
            🏠
          </button>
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

          {/* === Board column: game title + board container (everything
                 that should match the board's width lives inside the
                 container). === */}
          <div className="cc-board-column" ref={boardColumnRef}>
            {/* Game title — centered with the board, sits above the
                container so it doesn't affect the board's width. */}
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
                    <span className="cc-game-result"> {lichessHeaders.Result}</span>
                  )}
                </span>
              ) : (
                <span className="cc-game-players">
                  {(seriesScore.white > 0 || seriesScore.black > 0 || seriesScore.draws > 0) && (
                    <span className="cc-series-score">
                      {seriesScore.white}{'\u2013'}{seriesScore.black}{seriesScore.draws > 0 ? `\u2013${seriesScore.draws}` : ''}
                    </span>
                  )}
                </span>
              )}
            </div>

            {/* Board container: wraps EVERYTHING that should match the
                board's width — move strip, top player strip, eval bar
                (if top/bottom), board frame, bottom controls, bottom
                player strip, status pill.  Width is dynamically
                calculated by the ResizeObserver above. */}
            <div
              className="cc-board-container"
              style={boardSize != null ? { width: `${boardSize}px` } : undefined}
            >
              {/* === Move strip: SAN moves in a single scrollable row.
                  Always visible (even when empty) so the column has a
                  consistent height before any moves are made. === */}
              <div className="cc-move-strip">
                {fullHistory.length > 0 ? (
                  Array.from({ length: Math.ceil(fullHistory.length / 2) }, (_, i) => {
                    const whiteIdx = i * 2;
                    const blackIdx = i * 2 + 1;
                    return (
                      <span key={i} className="cc-move-pair">
                        <span className="cc-move-num">{i + 1}.</span>
                        {fullHistory[whiteIdx] && (
                          <button
                            type="button"
                            className={`cc-move-tag${viewPly === whiteIdx + 1 ? ' active' : ''}`}
                            onClick={() => onJumpTo(whiteIdx + 1)}
                          >
                            {fullHistory[whiteIdx]}
                          </button>
                        )}
                        {fullHistory[blackIdx] && (
                          <button
                            type="button"
                            className={`cc-move-tag${viewPly === blackIdx + 1 ? ' active' : ''}`}
                            onClick={() => onJumpTo(blackIdx + 1)}
                          >
                            {fullHistory[blackIdx]}
                          </button>
                        )}
                      </span>
                    );
                  })
                ) : (
                  <span className="cc-move-empty">No moves yet</span>
                )}
              </div>

              {/* Top player bar (clock, name, captures) */}
              <div className="cc-player-strip top">
                {clockEnabled && (
                  <ClockDisplay
                    side={topSide}
                    seconds={topSide === 'w' ? clock.whiteSeconds : clock.blackSeconds}
                    active={clock.running === topSide}
                    label={topSide === 'w' ? (onlinePlayerNames?.white ?? 'White') : (onlinePlayerNames?.black ?? 'Black')}
                  />
                )}
                <div
                  className={`cc-player-name cc-player-${topSide === 'w' ? 'white' : 'black'}`}
                >
                  <span className="cc-player-username">
                    {onlinePlayerNames
                      ? (topSide === 'w' ? onlinePlayerNames.white : onlinePlayerNames.black)
                      : topSide === 'w'
                        ? lichessHeaders?.White ?? 'White'
                        : lichessHeaders?.Black ?? 'Black'}
                  </span>
                  <span className="cc-player-rating">
                    {onlinePlayerNames
                      ? (topSide === 'w'
                        ? onlinePlayerNames.whiteRating != null ? `(${onlinePlayerNames.whiteRating})` : ''
                        : onlinePlayerNames.blackRating != null ? `(${onlinePlayerNames.blackRating})` : '')
                      : topSide === 'w'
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

              {/* Eval bar at top (if configured) */}
              {showEvalBar && settings.evalBarPosition === 'top' && (
                <div className="cc-eval-bar-external cc-eval-pos-top">
                  <EvalBar
                    scoreCp={scoreCpWhite}
                    scoreMate={scoreMateWhite}
                    showText
                    orientation="horizontal"
                    position="top"
                    title={engine.bestLine ? `Depth ${engine.bestLine.depth}` : 'Eval'}
                    status={engine.status}
                    bestLine={engine.bestLine}
                    gameEndReason={evalBarGameEndReason}
                  />
                </div>
              )}

              {/* Board frame: a perfect square (aspect-ratio 1) with
                  even padding on all sides. */}
              <div className="cc-board-frame">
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
                        gameEndReason={evalBarGameEndReason}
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
              </div>

              {/* Eval bar at bottom (if configured) */}
              {showEvalBar && settings.evalBarPosition === 'bottom' && (
                <div className="cc-eval-bar-external cc-eval-pos-bottom">
                  <EvalBar
                    scoreCp={scoreCpWhite}
                    scoreMate={scoreMateWhite}
                    showText
                    orientation="horizontal"
                    position="bottom"
                    title={engine.bestLine ? `Depth ${engine.bestLine.depth}` : 'Eval'}
                    status={engine.status}
                    bestLine={engine.bestLine}
                    gameEndReason={evalBarGameEndReason}
                  />
                </div>
              )}

              {/* === Bottom controls: arrow colors, nav, flip, draw/resign === */}
              <div className="cc-board-controls">
                <div className="cc-bc-arrows">
                  {(['purple', 'blue', 'green', 'yellow', 'red', 'black', 'white'] as const).map((c) => (
                    <button key={c} type="button" className={`cc-arrow-swatch cc-arrow-${c}${arrowColor === c ? ' selected' : ''}`} aria-label={`${c} arrow`} title={`${c[0].toUpperCase()}${c.slice(1)} arrow`} onClick={() => { setArrowColor(c); setCustomColor('#769b3f'); }} />
                  ))}
                  <input type="color" className="cc-color-picker" value={customColor} onChange={(e) => { setArrowColor(e.target.value); setCustomColor(e.target.value); }} title="Pick custom color" />
                  <button type="button" className="cc-bc-clear" onClick={onClearArrows} disabled={arrows.length === 0} title="Clear all arrows (Esc)">Clear</button>
                </div>
                <div className="cc-bc-nav">
                  <button type="button" className="cc-bc-btn" onClick={onJumpBack} disabled={viewPly <= 0} title="Previous move (←)">‹</button>
                  <button type="button" className="cc-bc-btn" onClick={onJumpForward} disabled={viewPly >= fullHistory.length} title="Next move (→)">›</button>
                  <button type="button" className="cc-bc-btn" onClick={onFlip} title="Flip board">⇅</button>
                </div>
                <div className="cc-bc-live">
                  {isLivePlay && !isGameEnded && canResign && (
                    <button type="button" className="cc-bc-btn" onClick={onResign} title="Resign">⚑</button>
                  )}
                  {isLivePlay && !isGameEnded && canOfferDraw && (
                    <button type="button" className="cc-bc-btn" onClick={onOfferDraw} title="Offer draw">½</button>
                  )}
                  {isGameEnded && !isReviewMode && settings.gameMode !== 'analysis' && (
                    <>
                      <button type="button" className="cc-bc-btn primary" onClick={onReview}>Review</button>
                      <button type="button" className="cc-bc-btn" onClick={onEnterAnalysis}>Analyze</button>
                    </>
                  )}
                </div>
              </div>

              {/* Bottom player bar */}
              <div className="cc-player-strip bottom">
                <div
                  className={`cc-player-name cc-player-${bottomSide === 'w' ? 'white' : 'black'}`}
                >
                  <span className="cc-player-username">
                    {onlinePlayerNames
                      ? (bottomSide === 'w' ? onlinePlayerNames.white : onlinePlayerNames.black)
                      : bottomSide === 'w'
                        ? lichessHeaders?.White ?? 'White'
                        : lichessHeaders?.Black ?? 'Black'}
                  </span>
                  <span className="cc-player-rating">
                    {onlinePlayerNames
                      ? (bottomSide === 'w'
                        ? onlinePlayerNames.whiteRating != null ? `(${onlinePlayerNames.whiteRating})` : ''
                        : onlinePlayerNames.blackRating != null ? `(${onlinePlayerNames.blackRating})` : '')
                      : bottomSide === 'w'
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

            <WaitingDialog
              open={onlineWaiting}
              label="Waiting for opponent…"
              onCancel={onCancelChallenge}
              onNewOpponent={onNewOpponent}
            />
           </div>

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
                {/* Top row: review buttons aligned with White player strip */}
                <div className="cc-sidebar-top">
                  {isGameEnded && !isReviewMode && <button className="cc-review-btn" onClick={onReview}><span className="cc-action-icon">↻</span> Game Review</button>}
                  {isReviewMode && <button className="cc-review-btn" onClick={onExitReview}>Back to result</button>}
                  {fullHistory.length > 0 && (
                    <button className="cc-review-btn cc-capture-btn" onClick={() => setCaptureGameOpen(true)}>
                      <span className="cc-action-icon">🎬</span> Capture Game
                    </button>
                  )}
                </div>

                {/* Engine status + error inline */}
                {engine.status === 'error' && engine.error && (
                  <div className="cc-engine-error" style={{padding:'6px 12px'}}>{engine.error}</div>
                )}

                <div className="cc-sidebar-section cc-move-list">
                  {/* Review tabs: show when classifications are available */}
                  {isReviewMode && moveClassifications.classifications.length > 0 && (
                    <div className="cc-review-tabs">
                      <button type="button" className={`cc-review-tab${sidebarTab === 'moves' ? ' active' : ''}`} onClick={() => setSidebarTab('moves')}>Moves</button>
                      <button type="button" className={`cc-review-tab${sidebarTab === 'review' ? ' active' : ''}`} onClick={() => setSidebarTab('review')}>Review</button>
                    </div>
                  )}
                  {sidebarTab === 'review' && isReviewMode && moveClassifications.classifications.length > 0 ? (
                    <ReviewPanel
                      classifications={moveClassifications.classifications}
                      resultText={gameResultText}
                    />
                  ) : (
                    <>
                      {/* Engine status + nav buttons on one line */}
                      <div className="cc-sidebar-status-row">
                        <div className="cc-engine-status">{engineStatusText}</div>
                        <div className="cc-moves-nav">
                          <button className="cc-nav-btn" onClick={onJumpStart} disabled={viewPly <= 0} aria-label="Jump to start" title="Jump to start">⏮</button>
                          <button className="cc-nav-btn" onClick={onJumpBack} disabled={viewPly <= 0} aria-label="Step back" title="Step back (←)">◀</button>
                          <button className="cc-nav-btn" onClick={onJumpForward} disabled={viewPly >= fullHistory.length} aria-label="Step forward" title="Step forward (→)">▶</button>
                          <button className="cc-nav-btn" onClick={onJumpEnd} disabled={viewPly >= fullHistory.length} aria-label="Jump to end" title="Jump to end">⏭</button>
                        </div>
                      </div>
                      <MoveHistory history={fullHistory} sanMoves={moveHistorySANS} currentPly={viewPly} onJumpTo={onJumpTo} classifications={moveClassifications.classifications} enabledCategories={settings.reviewEnabledCategories} linesByPly={moveClassifications.linesByPly} perPlyEvals={analysisEvalsRef.current} currentEval={viewPly === 0 ? { cp: null, mate: null } : analysisEvalsRef.current.get(viewPly) ?? { cp: null, mate: null }} engineStatus={{ depth: engine.bestLine?.depth ?? 0, thinking: engine.status === 'thinking' }} opening={lichessHeaders?.Opening ?? moveClassifications.openingName} />
                      {engine.allLines.length > 0 && (
                        <div className="cc-engine-line">
                          <div className="cc-engine-line-label">Best lines</div>
                          {engine.allLines.slice(0, settings.analysisLineCount).map((line, idx) => {
                            const evalStr = line.scoreMate !== null
                              ? `M${Math.abs(line.scoreMate)}`
                              : (line.scoreCp !== null
                                ? `${line.scoreCp > 0 ? '+' : ''}${(line.scoreCp / 100).toFixed(2)}`
                                : '');
                            return (
                              <div key={idx} className="cc-engine-line-row">
                                <span className="cc-engine-line-eval">{evalStr}</span>
                                <span className="cc-engine-line-pv">{line.pv.length > 0 ? convertPvToSan(fen, line.pv).join(' ') : '\u2014'}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Footer */}
                <div className="cc-sidebar-footer">
                  {isLivePlay && !isGameEnded && (
                    <div className="cc-game-actions">
                      {canResign && <button className="cc-action-btn" onClick={onResign}><span className="cc-action-icon">⚑</span> Resign</button>}
                      {canOfferDraw && <button className="cc-action-btn" onClick={onOfferDraw}>🤝 Offer Draw</button>}
                    </div>
                  )}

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
      <GameResultDialog
        open={showGameResultNow}
        resultText={gameResultText}
        onRematch={onRematch}
        onAnalyse={onAnalyseFromResult}
        onReview={onReviewFromResult}
        onClose={onCloseGameResult}
      />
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
      <CaptureGameDialog
        open={captureGameOpen}
        onClose={() => setCaptureGameOpen(false)}
        fullHistory={fullHistory}
        classifications={moveClassifications.classifications}
        defaultCategories={settings.reviewEnabledCategories}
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
