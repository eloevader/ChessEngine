// Stockfish 18 wrapper.  We keep TWO engine instances:
//   - the "live" engine powers the eval bar (analysis + review + computer
//     turns).  It is the only one the user sees; its job is to evaluate
//     the *current* position to full depth without interruption.
//   - the "background" engine powers the per-ply review classification
//     pass in useMoveClassification.  It walks every ply of the game
//     back-to-back and is *deliberately* allowed to take its time; its
//     evals feed CPL-based classification tags and per-ply best lines.
//
// Why two?  The classification loop has to call evaluate() 80-200 times
// per game.  Each call sends "stop" to the engine, which interrupts the
// current search.  If both passes shared one engine, the live eval would
// never reach depth 22 / 3000 ms — the displayed eval would be at a
// shallow depth and would diverge wildly from the analysis page (and
// from Lichess).  Splitting them lets the live engine converge and lets
// the background engine grind through the game at its own pace.
//
// Future option: the full SFNNv10 engine (113 MB) can be hosted on a
// free cloud provider (Cloudflare R2, Bunny CDN, …) and imported at
// runtime.  See src/config/fullEngine.ts for the size/format constants.

export interface MultiPvLine {
  cp: number;
  mate: number | null;
}

export interface EvalResult {
  cp: number;
  mate: number | null;
  bestMove: string;
  depth: number;
  /** Additional PVs when multi-PV mode is active (PV 2, 3, …). */
  multiPv?: MultiPvLine[];
}

interface PendingEval {
  cp: number | null;
  mate: number | null;
  depth: number;
  resolve: (result: EvalResult) => void;
  gen: number;
  /** Per-PV scores indexed by pvNumber-1 (pv1 = entry 0, always the main score). */
  multiPv: { cp: number | null; mate: number | null }[];
  /**
   * True once a newer request has superseded this one. The engine is
   * still draining info lines / bestmove for the OLD position when we
   * receive them — if we DELETE the old entry (as we used to), the
   * handlers fall through to the NEW entry and write the OLD position's
   * cp into it, briefly making the eval bar show the wrong move.  We
   * keep stale entries around so the handlers can skip them by flag.
   */
  stale: boolean;
}

const ENGINE_URL = '/stockfish/stockfish.js';

function fenSideToMove(fen: string): 'w' | 'b' {
  return (fen.split(' ')[1] ?? 'w') as 'w' | 'b';
}

function createEngine(multiPv = 1) {
  let worker: Worker | null = null;
  let initPromise: Promise<Worker> | null = null;
  let initError: string | null = null;
  let currentMultiPv = multiPv;
  const pendingEvals = new Map<number, PendingEval>();
  let currentEvalId = 0;
  let currentGeneration = 0;

  function applyConfig(w: Worker) {
    if (configThreads > 1) {
      w.postMessage(`setoption name Threads value ${configThreads}`);
    }
    w.postMessage('setoption name Hash value 64');
    w.postMessage('setoption name UCI_AnalyseMode value true');
    if (currentMultiPv > 1) {
      w.postMessage(`setoption name MultiPV value ${currentMultiPv}`);
    }
  }

  function init(): Promise<Worker> {
    if (worker) return Promise.resolve(worker);
    if (initError) return Promise.reject(new Error(initError));
    if (initPromise) return initPromise;

    initPromise = new Promise<Worker>((resolve, reject) => {
      // Safety net: if the worker never sends readyok (WASM crash, lost
      // postMessage, browser hiccup), reject after 12 s so the
      // classification loop can move on instead of hanging forever.
      const timer = setTimeout(() => {
        initError = 'Stockfish init timeout (12s)';
        reject(new Error(initError));
      }, 12000);

      try {
        const w = new Worker(ENGINE_URL);
        w.onerror = (e) => {
          clearTimeout(timer);
          initError = (e as ErrorEvent).message || 'Worker error';
          reject(new Error(initError));
        };
        w.onmessage = (e: MessageEvent) => {
          // Only process messages from *our* worker.  Defensive guard in
          // case the engine is ever torn down and replaced.
          if (worker !== w) return;
          const line = typeof e.data === 'string' ? e.data : '';
          if (!line) return;
          if (line === 'uciok' || line === 'readyok') {
            if (line === 'readyok') {
              clearTimeout(timer);
              applyConfig(w);
              resolve(w);
            }
            return;
          }
          if (line.startsWith('id ') || line.startsWith('option ') || line.startsWith('uci ') || line.startsWith('info string')) {
            return;
          }
          if (line.startsWith('bestmove ')) {
            for (const [id, entry] of pendingEvals) {
              if (entry.stale) {
                // Old request whose drain is still arriving.  Drop it
                // now that the engine has confirmed it finished the
                // OLD position.
                pendingEvals.delete(id);
                continue;
              }
              if (entry.gen === currentGeneration) {
                pendingEvals.delete(id);
                const parts = line.split(' ');
                const multiPv: MultiPvLine[] = [];
                for (let i = 1; i < entry.multiPv.length; i++) {
                  const pv = entry.multiPv[i];
                  if (pv.cp !== null || pv.mate !== null) {
                    multiPv.push({ cp: pv.cp ?? 0, mate: pv.mate });
                  }
                }
                entry.resolve({
                  cp: entry.cp ?? 0,
                  mate: entry.mate ?? null,
                  bestMove: parts[1] ?? '',
                  depth: entry.depth,
                  multiPv: multiPv.length > 0 ? multiPv : undefined,
                });
                return;
              }
            }
            return;
          }
          if (line.startsWith('info ')) {
            for (const entry of pendingEvals.values()) {
              if (entry.stale) continue; // skip old position's drain
              if (entry.gen === currentGeneration) {
                const parts = line.split(' ');
                const depthIdx = parts.indexOf('depth');
                const cpIdx = parts.indexOf('cp');
                const mateIdx = parts.indexOf('mate');
                const multiPvIdx = parts.indexOf('multipv');
                const pvNum = multiPvIdx >= 0 ? parseInt(parts[multiPvIdx + 1], 10) : 1;
                if (depthIdx >= 0) entry.depth = parseInt(parts[depthIdx + 1], 10) || 0;
                if (cpIdx >= 0) { const v = parseInt(parts[cpIdx + 1], 10); if (!isNaN(v)) { if (pvNum === 1) entry.cp = v; entry.multiPv[pvNum - 1] = { ...entry.multiPv[pvNum - 1], cp: v }; } }
                if (mateIdx >= 0) { const v = parseInt(parts[mateIdx + 1], 10); if (!isNaN(v)) { if (pvNum === 1) entry.mate = v; entry.multiPv[pvNum - 1] = { ...entry.multiPv[pvNum - 1], mate: v }; } }
                break;
              }
            }
          }
        };
        w.postMessage('uci');
        // UCI protocol: the engine only sends "readyok" after we ask.
        // Without this, init() would hang forever.
        w.postMessage('isready');
        worker = w;
      } catch (e: any) {
        clearTimeout(timer);
        initError = e.message || 'Worker init failed';
        reject(new Error(initError));
      }
    });

    initPromise.catch((e) => {
      initError = e.message || 'Unknown Stockfish init error';
    });

    return initPromise;
  }

  async function evaluatePosition(fen: string, depth: number, movetime: number = 3000): Promise<EvalResult> {
    const w = await init();

    // Cancel any prior in-flight eval: resolve those promises with the
    // last cp we saw (or 0) so they don't hang forever, and mark the
    // entries stale.  We deliberately do NOT delete the stale entries
    // — the engine is still in the middle of streaming info lines and
    // a bestmove for the OLD position.  Those lines arrive AFTER we've
    // sent `position fen <new>` + `go`, and if we deleted the old entry
    // the info/bestmove handlers would fall through to the NEW entry by
    // `gen === currentGeneration` and write the OLD position's cp into
    // it.  Stale flag lets the handlers skip those lines cleanly.  The
    // entries are removed from the map by the bestmove handler once the
    // engine's drain catches up.
    for (const [, staleEntry] of pendingEvals) {
      staleEntry.stale = true;
      staleEntry.resolve({
        cp: staleEntry.cp ?? 0,
        mate: staleEntry.mate ?? null,
        bestMove: '',
        depth: staleEntry.depth,
        multiPv: undefined,
      });
    }

    currentGeneration++;
    const myGen = currentGeneration;
    const id = ++currentEvalId;

    w.postMessage('stop');

    const stm = fenSideToMove(fen);
    const entry: PendingEval = {
      cp: null,
      mate: null,
      depth: 0,
      resolve: () => {},
      gen: myGen,
      multiPv: Array.from({ length: Math.max(1, currentMultiPv) }, () => ({ cp: null, mate: null })),
      stale: false,
    };

    pendingEvals.set(id, entry);
    w.postMessage(`position fen ${fen}`);
    w.postMessage(`go depth ${depth} movetime ${movetime}`);

    // Safety net: if the engine never sends bestmove (WASM crash, lost
    // worker, browser hiccup), reject instead of hanging the whole
    // classification loop.  movetime + 5 s grace is plenty.
    const timeoutMs = movetime + 5000;

    return new Promise<EvalResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pendingEvals.get(id) === entry) {
          pendingEvals.delete(id);
          // Send a stop in case the engine is still searching; it
          // will eventually reply with bestmove but the timeout has
          // already fired.
          try { w.postMessage('stop'); } catch { /* worker gone */ }
          reject(new Error(`Stockfish timeout after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      entry.resolve = (raw) => {
        clearTimeout(timer);
        const whiteCp = stm === 'w' ? raw.cp : -raw.cp;
        const whiteMate = raw.mate === null ? null : (stm === 'w' ? raw.mate : -raw.mate);
        const multiPv = raw.multiPv?.map(pv => ({
          cp: stm === 'w' ? pv.cp : -pv.cp,
          mate: pv.mate === null ? null : (stm === 'w' ? pv.mate : -pv.mate),
        }));
        resolve({
          cp: whiteCp,
          mate: whiteMate,
          bestMove: raw.bestMove,
          depth: raw.depth,
          multiPv,
        });
      };
    });
  }

  function configure(opts: { threads?: number; multiPv?: number }) {
    if (opts.threads !== undefined && worker) {
      worker.postMessage(`setoption name Threads value ${configThreads}`);
    }
    if (opts.multiPv !== undefined && currentMultiPv !== opts.multiPv && worker) {
      currentMultiPv = opts.multiPv;
      worker.postMessage(`setoption name MultiPV value ${opts.multiPv}`);
    }
  }

  function isReady(): boolean {
    return worker !== null;
  }

  function getError(): string | null {
    return initError;
  }

  function setMultiPv(n: number) {
    currentMultiPv = n;
    if (worker) {
      worker.postMessage(`setoption name MultiPV value ${n}`);
    }
  }

  return { init, evaluatePosition, configure, isReady, getError, setMultiPv };
}

// Module-level config.  Shared by both engine instances so the user
// gets the same threads/depth regardless of which one is running.
let configThreads = 1;
let configDepth = 18;

const liveEngine = createEngine(1);
const backgroundEngine = createEngine(3);

export function configureEngine(opts: { threads?: number; depth?: number }) {
  if (opts.threads !== undefined) configThreads = Math.max(1, Math.min(32, Math.floor(opts.threads)));
  if (opts.depth !== undefined) configDepth = Math.max(1, Math.min(40, Math.floor(opts.depth)));
  liveEngine.configure({ threads: configThreads });
  backgroundEngine.configure({ threads: configThreads });
}

/** Evaluate on the live engine.  Used by the analysis / review eval bar
 *  and the computer-player turn.  Never call this from the review
 *  classification pass — that would re-introduce the interrupt problem
 *  and re-create the 200 cp eval spikes. */
export async function evaluatePosition(fen: string, depth: number = configDepth, movetime: number = 3000): Promise<EvalResult> {
  return liveEngine.evaluatePosition(fen, depth, movetime);
}

/** Evaluate on the background engine.  Reserved for the per-ply
 *  classification pass in useMoveClassification. */
export async function evaluatePositionBackground(fen: string, depth: number = configDepth, movetime: number = 3000): Promise<EvalResult> {
  return backgroundEngine.evaluatePosition(fen, depth, movetime);
}

export function isStockfishReady(): boolean {
  return liveEngine.isReady();
}

export function getStockfishError(): string | null {
  return liveEngine.getError();
}
