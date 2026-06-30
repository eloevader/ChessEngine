import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAccount } from '../api/lichessClient';
import type { LichessGameInfo } from '../api/lichessClient';
import { fetchLichessGameById, parsePgn } from '../chess/lichessImport';
import { getToken } from './lichessToken';

type PerfType = 'bullet' | 'blitz' | 'rapid' | 'classical';

interface GameHistoryProps {
  open: boolean;
  onClose: () => void;
  onSelect: (moves: string, headers: Record<string, string>) => void;
}

const PERF_TYPES: { key: PerfType; label: string }[] = [
  { key: 'bullet', label: 'Bullet' },
  { key: 'blitz', label: 'Blitz' },
  { key: 'rapid', label: 'Rapid' },
  { key: 'classical', label: 'Classical' },
];

const GAME_URL_REGEX = /^https?:\/\/(?:www\.)?lichess\.org\/([\w-]+)/;

function isGameUrl(val: string): string | null {
  const m = GAME_URL_REGEX.exec(val.trim());
  return m ? m[1] : null;
}

export function GameHistory({ open, onClose, onSelect }: GameHistoryProps) {
  const [games, setGames] = useState<LichessGameInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<PerfType>('bullet');
  const [activeView, setActiveView] = useState<'history' | 'import'>('history');
  const [importInput, setImportInput] = useState('');
  const [importing, setImporting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const loadedTabs = useRef<Set<PerfType>>(new Set());
  // Stash the latest resolved username in a ref so async callbacks fired
  // by setState on the same tick still see the right value.
  const usernameRef = useRef<string | null>(null);

  // When the dialog opens, resolve the username from the PAT and
  // auto-load the Bullet tab.
  useEffect(() => {
    if (!open) return;
    setError(null);
    setGames([]);
    loadedTabs.current.clear();
    setActiveTab('bullet');
    setActiveView('history');
    setImportInput('');
    if (!getToken()) {
      setError('Add your Lichess PAT in Settings to load your game history.');
      return;
    }
    fetchAccount()
      .then((u) => {
        if (!u) { setError('Could not read your profile — check your PAT in Settings.'); return; }
        usernameRef.current = u.username;
        void doFetch('bullet');
      })
      .catch(() => setError('Authentication failed.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const doFetch = async (perf: PerfType) => {
    const u = usernameRef.current;
    if (!u) return;
    if (loadedTabs.current.has(perf)) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/lichess-games?user=${encodeURIComponent(u)}&perf=${perf}&max=25`, {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(text || `Lichess returned ${res.status}`);
      }
      const data = await res.json();
      setGames((prev) => {
        const filtered = prev.filter((g) => g.speed !== perf);
        return [...filtered, ...(data.games ?? [])];
      });
      loadedTabs.current.add(perf);
    } catch (err) {
      setError((err as Error).message || 'Failed to load games.');
    } finally {
      setLoading(false);
    }
  };

  const onTabClick = (perf: PerfType) => {
    setActiveTab(perf);
    setActiveView('history');
    void doFetch(perf);
  };

  const visibleGames = useMemo(
    () => games.filter((g) => g.speed === activeTab),
    [games, activeTab],
  );

  const onGameClick = async (g: LichessGameInfo) => {
    try {
      const full = await fetchLichessGameById(g.id);
      const { moves } = parsePgn(full.pgn);
      onSelect(moves, {
        Event: g.rated ? 'Rated game' : 'Casual game',
        Site: 'https://lichess.org',
        Date: new Date(g.createdAt).toISOString().split('T')[0],
        White: g.players.white.name ?? '?',
        Black: g.players.black.name ?? '?',
        Result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
        ...(g.players.white.rating ? { WhiteElo: String(g.players.white.rating) } : {}),
        ...(g.players.black.rating ? { BlackElo: String(g.players.black.rating) } : {}),
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const onImportClick = async () => {
    const val = importInput.trim();
    if (!val) { setError('Enter a Lichess game URL.'); return; }
    const gameId = isGameUrl(val);
    if (!gameId) { setError('Not a valid Lichess game URL.'); return; }
    setImporting(true);
    setError(null);
    try {
      const full = await fetchLichessGameById(gameId);
      const { moves } = parsePgn(full.pgn);
      onSelect(moves, {
        White: full.white, Black: full.black, Result: full.result,
        Date: full.date, Opening: full.opening, Event: full.speed,
        WhiteElo: full.whiteRating, BlackElo: full.blackRating,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setImporting(false);
    }
  };

  useEffect(() => {
    if (open && activeView === 'import') {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open, activeView]);

  if (!open) return null;

  return (
    <div className="ng-backdrop" onClick={onClose}>
      <div className="ng-dialog gh-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="ng-header">
          <h2>Game History</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">{'✕'}</button>
        </div>

        <div className="gh-subtabs" role="tablist">
          <button
            role="tab"
            aria-selected={activeView === 'history'}
            className={`gh-subtab${activeView === 'history' ? ' active' : ''}`}
            onClick={() => setActiveView('history')}
          >
            Recent games
          </button>
          <button
            role="tab"
            aria-selected={activeView === 'import'}
            className={`gh-subtab${activeView === 'import' ? ' active' : ''}`}
            onClick={() => setActiveView('import')}
          >
            Import by URL
          </button>
        </div>

        {activeView === 'history' && (
          <>
            <div className="lichess-perf-tabs" role="tablist">
              {PERF_TYPES.map(({ key, label }) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={activeTab === key}
                  className={`lichess-perf-tab${activeTab === key ? ' active' : ''}`}
                  onClick={() => onTabClick(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {loading && <div className="lichess-loading">Loading games…</div>}
            {error && <div className="lichess-error">{error}</div>}
            {!loading && !error && (
              <div className="lichess-games-list">
                {visibleGames.length === 0 ? (
                  <div className="lichess-empty">No {activeTab} games found.</div>
                ) : (
                  visibleGames.map((g) => (
                    <button
                      key={g.id}
                      className="lichess-game-row"
                      onClick={() => void onGameClick(g)}
                    >
                      <div className="lichess-game-line1">
                        <span className="lichess-players">
                          {g.players.white.name ?? '?'} vs {g.players.black.name ?? '?'}
                        </span>
                        <span className="lichess-result">{g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}</span>
                      </div>
                      <div className="lichess-game-line2">
                        <span className="lichess-meta">
                          {new Date(g.createdAt).toISOString().split('T')[0]} · {g.rated ? 'Rated' : 'Casual'}
                        </span>
                        <span className="lichess-ratings">
                          {g.players.white.rating ?? '?'} – {g.players.black.rating ?? '?'}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </>
        )}

        {activeView === 'import' && (
          <>
            <div className="lichess-input-row">
              <input
                ref={inputRef}
                type="text"
                placeholder="https://lichess.org/abc12345"
                value={importInput}
                onChange={(e) => setImportInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void onImportClick();
                }}
                disabled={importing}
                className="lichess-username"
              />
              <button
                className="primary-action"
                onClick={() => void onImportClick()}
                disabled={importing}
              >
                {importing ? 'Loading…' : 'Import'}
              </button>
            </div>
            {error && <div className="lichess-error">{error}</div>}
          </>
        )}
      </div>
    </div>
  );
}
