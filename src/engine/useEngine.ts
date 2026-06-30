import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluatePosition as stockfishEvaluate, isStockfishReady, configureEngine } from './stockfish';
import { useSettings } from '../settings/SettingsStore';

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'thinking' | 'error';

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth: number;
  scoreCp: number | null;
  scoreMate: number | null;
  pv: string[];
  nps: number;
  timeMs: number;
  nodes: number;
}

export interface UseEngineReturn {
  status: EngineStatus;
  error: string | null;
  bestLine: EngineLine | null;
  allLines: EngineLine[];
  scoreCp: number | null;
  scoreMate: number | null;
  bestMove: string | null;
  evalVersion: number;
  requestEval: (fen: string) => void;
  evalPosition: (fen: string, multiPv?: number) => Promise<{ bestMove: string; scoreCp: number | null; scoreMate: number | null; lines?: EngineLine[] }>;
  stop: () => void;
  clearBestMove: () => void;
}

export const THINK_TIME_MS: Record<string, number> = {
  instant: 200, fast: 800, normal: 2500, slow: 6000, maximum: 30000,
};

export function useEngine(): UseEngineReturn {
  const settings = useSettings();
  const [status, setStatus] = useState<EngineStatus>('loading');
  const [error] = useState<string | null>(null);
  const [bestLine, setBestLine] = useState<EngineLine | null>(null);
  const [allLines, setAllLines] = useState<EngineLine[]>([]);
  const [scoreCp, setScoreCp] = useState<number | null>(null);
  const [scoreMate, setScoreMate] = useState<number | null>(null);
  const [bestMove, setBestMove] = useState<string | null>(null);
  const [evalVersion, setEvalVersion] = useState(0);
  const debounceRef = useRef<number | null>(null);
  const requestTokenRef = useRef(0);

  // Push the user-configured threads + depth into the engine whenever
  // they change.  The engine applies them to the current or next search.
  useEffect(() => {
    configureEngine({ threads: settings.engineThreads, depth: settings.engineDepth });
  }, [settings.engineThreads, settings.engineDepth]);

  const requestEval = useCallback((fen: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const myToken = ++requestTokenRef.current;
    // 350 ms settle: if the user is still scrubbing through plies, the
    // debounce keeps resetting and we never start the engine.  Once they
    // pause for 350 ms the engine is allowed to run.  300 ms movetime
    // keeps the total cycle around 650 ms, which is short enough that
    // the engine finishes before the user is likely to navigate again
    // — this also keeps the worker from queueing multiple in-flight
    // searches whose `info`/`bestmove` lines would race (see
    // stockfish.ts PendingEval.stale).
    debounceRef.current = window.setTimeout(async () => {
      setStatus('thinking');
      try {
        const result = await stockfishEvaluate(fen, settings.engineDepth, 300);
        if (myToken !== requestTokenRef.current) return;
        // Sanity check: discard wild evals.
        const sane = result.mate !== null || (result.cp >= -1500 && result.cp <= 1500);
        if (!sane) return;
        // Depth gate: with a 300 ms movetime the engine usually reaches
        // depth 4-6.  Accept anything >= 2 for non-mate evals.  Forced
        // mates (mate !== null) can be discovered at depth 1 and are
        // always shown.
        if (result.mate === null && result.depth < 2) return;
        const line: EngineLine = {
          multipv: 1,
          depth: result.depth,
          seldepth: result.depth,
          scoreCp: result.mate === null ? result.cp : null,
          scoreMate: result.mate,
          pv: [result.bestMove],
          nps: 0, timeMs: 0, nodes: 0,
        };
        setBestLine(line);
        setAllLines([line]);
        if (result.mate !== null) { setScoreMate(result.mate); setScoreCp(null); }
        else { setScoreCp(result.cp); setScoreMate(null); }
        setBestMove(result.bestMove);
        setStatus('ready');
        setEvalVersion((v) => v + 1);
      } catch (e) {
        setBestMove(null);
      }
    }, 350);
  }, [settings.engineDepth]);

  const evalPosition = useCallback(async (fen: string, _multiPv = 1, _movetime?: number, depth?: number) => {
    const result = await stockfishEvaluate(fen, depth ?? settings.engineDepth);
    if (!result.bestMove && result.cp === 0 && result.mate === null) {
      return { bestMove: '', scoreCp: null, scoreMate: null };
    }
    const line: EngineLine = {
      multipv: 1,
      depth: result.depth,
      seldepth: result.depth,
      scoreCp: result.mate === null ? result.cp : null,
      scoreMate: result.mate,
      pv: result.bestMove ? [result.bestMove] : [],
      nps: 0, timeMs: 0, nodes: 0,
    };
    return {
      bestMove: result.bestMove,
      scoreCp: result.mate === null ? result.cp : null,
      scoreMate: result.mate,
      lines: [line],
    };
  }, []);

  const stop = useCallback(() => {
    if (debounceRef.current) { clearTimeout(debounceRef.current); debounceRef.current = null; }
    setStatus('ready');
  }, []);

  const clearBestMove = useCallback(() => { setBestMove(null); }, []);

  return useMemo(() => ({
    status, error, bestLine, allLines, scoreCp, scoreMate, bestMove, evalVersion,
    requestEval, evalPosition, stop, clearBestMove,
  }), [status, error, bestLine, allLines, scoreCp, scoreMate, bestMove, evalVersion, requestEval, evalPosition, stop, clearBestMove]);
}
