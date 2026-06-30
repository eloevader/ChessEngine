import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  classifyMove,
  isBookMove,
  type ClassifiedPly,
  type MoveEval,
  type MoveTag,
} from './classifier';
import { loadBook, lookupBook } from './openingBook';
import { evaluatePositionBackground } from '../engine/stockfish';
import type { EngineLine } from '../engine/useEngine';

// Book lookups beyond this ply are wasted work — the Lichess openings
// TSV only has positions inside the first ~30 plies of theory.
const BOOK_LOOKUP_MAX_PLY = 30;

interface UseMoveClassificationOptions {
  history: string[];
  viewPly: number;
  enabled: boolean;
  lineCount: number;
  movetime?: number;
  depth?: number;
}

export function useMoveClassification(opts: UseMoveClassificationOptions) {
  const { history, viewPly, enabled, lineCount, depth } = opts;
  const evalCacheRef = useRef<Map<number, MoveEval>>(new Map());
  const linesByPlyRef = useRef<Map<number, EngineLine[]>>(new Map());
  const cancelRef = useRef(false);
  const runningRef = useRef(false);
  const currentGeneration = useRef(0);
  const bookRef = useRef<Map<string, string> | null>(null);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [openingName, setOpeningName] = useState<string | null>(null);
  const [classificationsCache, setClassificationsCache] = useState<ClassifiedPly[]>([]);

  // Lazy-load the opening book once. The book is a position-only FEN
  // → opening name map built from lichess-org/chess-openings. It's
  // served from /openings/book.json (~896 KB) and is fully offline.
  useEffect(() => {
    if (bookRef.current !== null) return;
    let cancelled = false;
    loadBook().then((book) => {
      if (!cancelled) bookRef.current = book;
    });
    return () => { cancelled = true; };
  }, []);

  // Compute FENs at each ply (so eval-before / eval-after can be looked up).
  const fensAtPly = useMemo(() => {
    const fens: string[] = [new Chess().fen()];
    const c = new Chess();
    for (let i = 0; i < history.length; i++) {
      try { c.move(history[i]); fens.push(c.fen()); } catch { break; }
    }
    return fens;
  }, [history]);

  // Build classifications from the background-engine eval cache + the
  // opening book.  Book positions → 'book' tag, no classification.
  // Non-book positions → CPL-based classifyMove.
  const buildClassifications = useCallback(() => {
    const cache = evalCacheRef.current;
    const book = bookRef.current;
    const out: ClassifiedPly[] = [];
    for (let ply = 1; ply <= history.length; ply++) {
      const fen = fensAtPly[ply];
      const beforeEval = cache.get(ply - 1);
      const afterEval = cache.get(ply);
      const san = history[ply - 1];
      const bookName = book && ply <= BOOK_LOOKUP_MAX_PLY ? lookupBook(book, fen) : null;
      const hardcodedBook = isBookMove(history.slice(0, ply));
      const inBook = bookName != null || hardcodedBook.inBook;
      const bookOpening = bookName ?? hardcodedBook.opening ?? null;

      let classification: { tag: MoveTag; score: number; description: string };
      if (inBook) {
        classification = { tag: 'book', score: 2.5, description: `Book — ${bookOpening ?? 'known opening'}` };
      } else if (afterEval && beforeEval) {
        classification = classifyMove({
          evalBefore: beforeEval.cpAfter,
          evalAfter: afterEval.cpAfter,
          mateBefore: beforeEval.mateAfter,
          mateAfter: afterEval.mateAfter,
          fenBefore: fensAtPly[ply - 1],
          fenAfter: fensAtPly[ply],
          topLinesCp: beforeEval.topLinesCp,
        });
      } else {
        classification = { tag: '?', score: 0, description: 'Unclassified' };
      }

      out.push({
        ply,
        san,
        fen: fen ?? '',
        eval: afterEval ?? null,
        classification,
        book: { inBook, opening: bookOpening },
        isCheck: san.includes('+'),
        isMating: san.includes('#'),
      });
    }
    setClassificationsCache(out);
  }, [history, fensAtPly]);

  // Start the background classification pass.  Runs entirely on a
  // dedicated background engine instance so it never interrupts the
  // live engine that the eval bar is reading from.  Book moves are
  // skipped — the position is in book.json or matches a known opening
  // mainline, so it doesn't need an eval.  We DO evaluate the ply
  // immediately before each non-book move so CPL can be computed at
  // the book→non-book boundary.
  const startReview = useCallback(() => {
    if (runningRef.current) return;
    runningRef.current = true;
    cancelRef.current = false;
    currentGeneration.current++;
    evalCacheRef.current = new Map();
    linesByPlyRef.current = new Map();
    setLoading(true);

    // Decide which plies actually need an eval.  Ply 0 is always
    // evaluated (it's the starting position).  For every other ply,
    // we only need an eval if the move *to* that ply is non-book, OR
    // if the move to the next ply is non-book (in which case the
    // current ply is the last book position before non-book resumes,
    // and we need its eval to compute CPL on the next move).
    const book = bookRef.current;
    const isMoveInBook = (ply: number): boolean => {
      if (ply <= 0 || ply > history.length) return false;
      const fen = fensAtPly[ply];
      if (!fen) return false;
      const bookName = book && ply <= BOOK_LOOKUP_MAX_PLY ? lookupBook(book, fen) : null;
      const hardcodedBook = isBookMove(history.slice(0, ply));
      return bookName != null || hardcodedBook.inBook;
    };

    const pliesToEvaluate = new Set<number>([0]);
    for (let ply = 1; ply <= history.length; ply++) {
      if (!isMoveInBook(ply)) {
        pliesToEvaluate.add(ply);      // after the non-book move
        pliesToEvaluate.add(ply - 1);  // before the non-book move (boundary)
      }
    }
    const sortedPlies = Array.from(pliesToEvaluate).sort((a, b) => a - b);
    const total = sortedPlies.length;

    setProgress({ done: 0, total });
    setOpeningName(null);

    // First pass: mark all book positions immediately.  This shows the
    // opening right away even if the background engine takes a minute
    // to grind through non-book plies.
    buildClassifications();

    let done = 0;
    let cancelled = false;
    (async () => {
      for (const ply of sortedPlies) {
        if (cancelRef.current) { cancelled = true; break; }
        const fen = fensAtPly[ply];
        if (!fen) continue;
        try {
          // Shorter movetime (1500 ms) for the background pass — this
          // engine is dedicated, never interrupted, and CPL only needs
          // ~depth-20 precision.  Live engine keeps its 3000 ms.
          const result = await evaluatePositionBackground(fen, depth, 1500);
          if (cancelRef.current) { cancelled = true; break; }
          const cache = evalCacheRef.current;
          const next = new Map(cache);
          const topLinesCp = result.multiPv?.map(pv => pv.cp) ?? undefined;
          next.set(ply, {
            cpAfter: result.cp ?? 0,
            mateAfter: result.mate ?? null,
            cpBefore: 0,
            bestMove: result.bestMove,
            bestCp: result.cp,
            wasOnlyGoodMove: false,
            isSacrifice: false,
            topLinesCp,
          });
          evalCacheRef.current = next;
          const b = bookRef.current;
          if (b && ply <= BOOK_LOOKUP_MAX_PLY) {
            const name = lookupBook(b, fen);
            if (name !== null) setOpeningName(name);
          }
        } catch { /* skip — engine timeout / worker error */ }
        done++;
        setProgress({ done, total });
        // Rebuild classifications after each ply so the UI sees
        // updated tags as the engine produces evals.
        buildClassifications();
        await new Promise((r) => setTimeout(r, 0));
      }
      if (!cancelled) buildClassifications();
      setLoading(false);
      runningRef.current = false;
    })();
  }, [history, fensAtPly, lineCount, depth, buildClassifications]);

  const cancelReview = useCallback(() => {
    cancelRef.current = true;
    setLoading(false);
    runningRef.current = false;
    // Also wipe the cached classifications + per-ply best-lines so the
    // move list doesn't keep showing tags from a previous game / a
    // previous review. Without this the tags linger after the user
    // starts a new game or exits review mode.
    setClassificationsCache([]);
    linesByPlyRef.current = new Map();
  }, []);

  useEffect(() => {
    if (!enabled) { setOpeningName(null); return; }
    const c = classificationsCache.find((c) => c.ply === 1);
    if (c?.book.inBook && c.book.opening) {
      setOpeningName(c.book.opening);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  const currentScoreCp = useMemo(() => {
    const entry = evalCacheRef.current.get(viewPly);
    return entry ? entry.cpAfter : null;
  }, [viewPly, classificationsCache]);

  const currentScoreMate = useMemo(() => {
    const entry = evalCacheRef.current.get(viewPly);
    return entry ? entry.mateAfter : null;
  }, [viewPly, classificationsCache]);

  return {
    classifications: classificationsCache,
    summary: null,
    loading,
    progress,
    openingName,
    linesByPly: linesByPlyRef.current,
    currentScoreCp,
    currentScoreMate,
    startReview,
    cancelReview,
  };
}
