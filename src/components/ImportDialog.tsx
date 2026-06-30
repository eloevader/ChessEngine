import { useState, useEffect, useRef } from 'react';
import type { LichessGameSummary } from '../chess/lichessImport';
import { fetchLichessGames, fetchLichessGameById, parsePgn } from '../chess/lichessImport';
import { importPgn, importFen, type ImportResult } from '../chess/pgnUtils';

type PerfType = 'bullet' | 'blitz' | 'rapid' | 'classical';

interface ImportDialogProps {
  open: boolean;
  onClose: () => void;
  onSelect: (game: { moves: string[]; headers: Record<string, string>; fen?: string }) => void;
}

const PERF_TYPES: { key: PerfType; label: string }[] = [
  { key: 'bullet', label: 'Bullet' },
  { key: 'blitz', label: 'Blitz' },
  { key: 'rapid', label: 'Rapid' },
  { key: 'classical', label: 'Classical' },
];

const LS_USER_KEY = 'chess-analyzer.lichess.lastUser';
const LS_PERF_KEY = 'chess-analyzer.lichess.lastPerf';

const GAME_URL_REGEX = /^https?:\/\/(?:www\.)?lichess\.org\/([\w-]+)/;

function isGameUrl(val: string): string | null {
  const m = GAME_URL_REGEX.exec(val.trim());
  return m ? m[1] : null;
}

type ImportTab = 'lichess' | 'pgn-fen';

export function ImportDialog({ open, onClose, onSelect }: ImportDialogProps) {
  const [tab, setTab] = useState<ImportTab>('lichess');
  // Lichess tab state
  const [input, setInput] = useState('');
  const [activePerf, setActivePerf] = useState<PerfType>('blitz');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [games, setGames] = useState<LichessGameSummary[]>([]);
  // PGN/FEN tab state
  const [pgnInput, setPgnInput] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LS_USER_KEY);
      if (saved) setInput(saved);
      const savedPerf = localStorage.getItem(LS_PERF_KEY);
      if (savedPerf) setActivePerf(savedPerf as PerfType);
    } catch {}
  }, []);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const pgnRef = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    if (open) {
      setError(null);
      setGames([]);
      setLoading(false);
      setPgnInput('');
      setTab('lichess');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const doFetch = async (perf?: PerfType) => {
    const val = input.trim();
    if (!val) { setError('Enter a Lichess username or game URL.'); return; }

    const gameId = isGameUrl(val);
    if (gameId) {
      setLoading(true);
      setError(null);
      try {
        const g = await fetchLichessGameById(gameId);
        const { moves } = parsePgn(g.pgn);
        onSelect({
          moves,
          headers: {
            White: g.white, Black: g.black, Result: g.result,
            Date: g.date, Opening: g.opening, Event: g.speed,
            whiteRating: g.whiteRating, blackRating: g.blackRating,
          },
        });
        onClose();
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
      return;
    }

    const p = perf ?? activePerf;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchLichessGames(val, 25, p);
      if (result.length === 0) {
        setError(`No ${p} games found for "${val}".`);
      }
      setGames(result);
      try {
        localStorage.setItem(LS_USER_KEY, val);
        localStorage.setItem(LS_PERF_KEY, p);
      } catch {}
    } catch (err) {
      setError((err as Error).message);
      setGames([]);
    } finally {
      setLoading(false);
    }
  };

  const handlePgnImport = () => {
    const val = pgnInput.trim();
    if (!val) { setError('Paste PGN or FEN text.'); return; }

    // Try PGN first (starts with 1. or has tags), then FEN
    let result: ImportResult | null = null;

    // Detect FEN: contains piece chars and spaces, no "1."
    const looksLikeFen = /^[rnbqkpRNBQKP1-8\/\s-]+$/.test(val) && val.includes(' ');
    if (looksLikeFen) {
      result = importFen(val);
    } else {
      result = importPgn(val);
    }

    if (!result) {
      setError('Could not parse input. Paste a valid PGN or FEN.');
      return;
    }
    onSelect({ moves: result.moves, headers: result.headers, fen: result.fen });
    onClose();
  };

  if (!open) return null;
  return (
    <div className="promotion-backdrop" onClick={onClose}>
      <div
        className="promotion-dialog import-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Import</h2>
        <div className="import-tabs" role="tablist">
          <button
            role="tab"
            aria-selected={tab === 'lichess'}
            className={`import-tab${tab === 'lichess' ? ' active' : ''}`}
            onClick={() => setTab('lichess')}
          >
            <span className="icon-font-chess lichess" aria-hidden="true">🦊</span> Lichess
          </button>
          <button
            role="tab"
            aria-selected={tab === 'pgn-fen'}
            className={`import-tab${tab === 'pgn-fen' ? ' active' : ''}`}
            onClick={() => setTab('pgn-fen')}
          >
            PGN / FEN
          </button>
        </div>

        {tab === 'lichess' && (
          <div className="import-tab-content">
            <div className="lichess-input-row">
              <input
                ref={inputRef}
                type="text"
                placeholder="Username or game URL (e.g. DrNykterstein)"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void doFetch();
                }}
                disabled={loading}
                className="lichess-username"
              />
              <button
                className="primary-action"
                onClick={() => void doFetch()}
                disabled={loading}
              >
                {loading ? 'Loading\u2026' : 'Fetch'}
              </button>
            </div>
            {!isGameUrl(input) && (
              <div className="lichess-perf-tabs" role="tablist">
                {PERF_TYPES.map(({ key, label }) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={activePerf === key}
                    className={`lichess-perf-tab${activePerf === key ? ' active' : ''}`}
                    onClick={() => { setActivePerf(key); setGames([]); setError(null); void doFetch(key); }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {error && <div className="lichess-error">{error}</div>}
            {games.length > 0 && (
              <div className="lichess-games">
                <div className="lichess-games-header">
                  {games.length} recent {activePerf} game{games.length === 1 ? '' : 's'}
                </div>
                <div className="lichess-games-list">
                  {games.map((g) => {
                    const { moves } = parsePgn(g.pgn);
                    return (
                      <button
                        key={g.id}
                        className="lichess-game-row"
                        onClick={() => {
                          onSelect({
                            moves,
                            headers: {
                              White: g.white, Black: g.black, Result: g.result,
                              Date: g.date, Opening: g.opening, Event: g.speed,
                              whiteRating: g.whiteRating, blackRating: g.blackRating,
                            },
                          });
                          onClose();
                        }}
                      >
                        <div className="lichess-game-line1">
                          <span className="lichess-players">
                            {g.white}
                            {g.whiteRating && <span className="lichess-rating"> ({g.whiteRating})</span>}
                            {' vs '}
                            {g.black}
                            {g.blackRating && <span className="lichess-rating"> ({g.blackRating})</span>}
                          </span>
                          <span className={`lichess-result lichess-${g.result.replace('/', '-').replace('*', 'star')}`}>
                            {g.result}
                          </span>
                        </div>
                        <div className="lichess-game-line2">
                          <span>{g.opening || 'Unknown opening'}</span>
                          <span className="lichess-meta">
                            {g.date} · {moves.length} plies
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'pgn-fen' && (
          <div className="import-tab-content">
            <p className="import-hint">Paste a PGN or FEN string below.</p>
            <textarea
              ref={pgnRef}
              className="import-textarea"
              placeholder={`Paste PGN (e.g. 1. e4 e5 2. Nf3 ...)\nor FEN (e.g. rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1)`}
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              rows={6}
            />
            {error && <div className="lichess-error">{error}</div>}
            <div className="import-actions">
              <button
                className="primary-action"
                onClick={handlePgnImport}
                disabled={!pgnInput.trim()}
              >
                Import
              </button>
            </div>
          </div>
        )}

        <div className="lichess-actions">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
