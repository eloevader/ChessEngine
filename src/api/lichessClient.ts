import type { LichessUser, LichessGame, LichessGameFull, GameStateEvent, PerfType } from '../types/lichess';

const API_BASE = 'https://lichess.org/api';

function getToken(): string | null {
  return localStorage.getItem('lichess_access_token') || localStorage.getItem('lichess_personal_token');
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  if (!token) throw new Error('Not authenticated');
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function fetchAccount(): Promise<LichessUser | null> {
  try {
    const res = await authFetch(`${API_BASE}/account`);
    if (!res.ok) return null;
    return res.json();
  } catch {
    return null;
  }
}

export async function fetchOnlineGames(): Promise<LichessGame[]> {
  try {
    const res = await authFetch(`${API_BASE}/account/playing`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.nowPlaying ?? [];
  } catch {
    return [];
  }
}

export async function createChallenge(
  username: string,
  options: {
    rated?: boolean;
    clockLimit?: number;
    clockIncrement?: number;
    color?: 'white' | 'black' | 'random';
    variant?: string;
  } = {},
): Promise<{ id: string; url: string } | null> {
  try {
    const params = new URLSearchParams();
    if (options.rated !== undefined) params.set('rated', String(options.rated));
    if (options.clockLimit) params.set('clock.limit', String(options.clockLimit));
    if (options.clockIncrement) params.set('clock.increment', String(options.clockIncrement));
    if (options.color) params.set('color', options.color);
    if (options.variant) params.set('variant', options.variant);

    const res = await authFetch(`${API_BASE}/challenge/${username}?${params}`, { method: 'POST' });
    if (!res.ok) return null;
    const data = await res.json();
    return { id: data.id, url: data.url };
  } catch {
    return null;
  }
}

export async function createAiChallenge(
  level: number,
  options: {
    clockLimit?: number;
    clockIncrement?: number;
    color?: 'white' | 'black' | 'random';
  } = {},
): Promise<{ id: string } | null> {
  try {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');
    const body = new URLSearchParams();
    body.set('level', String(level));
    if (options.clockLimit) body.set('clock.limit', String(options.clockLimit));
    if (options.clockIncrement) body.set('clock.increment', String(options.clockIncrement));
    if (options.color) body.set('color', options.color);

    const res = await fetch(`${API_BASE}/challenge/ai`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const text = await res.text();
    if (!res.ok) {
      console.error('createAiChallenge failed:', res.status, text);
      return null;
    }
    const data = JSON.parse(text);
    const gameId = data.game?.id || data.id;
    return { id: gameId };
  } catch (err) {
    console.error('createAiChallenge error:', err);
    return null;
  }
}

export async function createOpenChallenge(
  options: {
    rated?: boolean;
    clockLimit?: number;
    clockIncrement?: number;
    variant?: string;
    color?: 'white' | 'black' | 'random';
  } = {},
): Promise<{ id: string; url: string } | null> {
  try {
    const token = getToken();
    if (!token) throw new Error('Not authenticated');
    const body = new URLSearchParams();
    if (options.rated !== undefined) body.set('rated', String(options.rated));
    if (options.clockLimit) body.set('clock.limit', String(options.clockLimit));
    if (options.clockIncrement) body.set('clock.increment', String(options.clockIncrement));
    if (options.variant) body.set('variant', options.variant);
    if (options.color) body.set('color', options.color);

    const res = await fetch(`${API_BASE}/challenge/open`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const text = await res.text();
    if (!res.ok) {
      console.error('createOpenChallenge failed:', res.status, text);
      return null;
    }
    const data = JSON.parse(text);
    return { id: data.id, url: data.url };
  } catch (err) {
    console.error('createOpenChallenge error:', err);
    return null;
  }
}

export async function acceptChallenge(challengeId: string): Promise<boolean> {
  try {
    const res = await authFetch(`${API_BASE}/challenge/${challengeId}/accept`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function declineChallenge(challengeId: string): Promise<boolean> {
  try {
    const res = await authFetch(`${API_BASE}/challenge/${challengeId}/decline`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchIncomingChallenges(): Promise<any[]> {
  try {
    const res = await authFetch(`${API_BASE}/challenge`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.in ?? [];
  } catch {
    return [];
  }
}

export async function makeBoardMove(gameId: string, move: string): Promise<boolean> {
  try {
    const res = await authFetch(`${API_BASE}/board/game/${gameId}/move/${move}`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function resignGame(gameId: string): Promise<boolean> {
  try {
    const res = await authFetch(`${API_BASE}/board/game/${gameId}/resign`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function drawGame(gameId: string, accept: boolean): Promise<boolean> {
  try {
    const res = await authFetch(
      `${API_BASE}/board/game/${gameId}/draw/${accept ? 'yes' : 'no'}`,
      { method: 'POST' },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function abortGame(gameId: string): Promise<boolean> {
  try {
    const res = await authFetch(`${API_BASE}/board/game/${gameId}/abort`, { method: 'POST' });
    return res.ok;
  } catch {
    return false;
  }
}

export interface LichessGameInfo {
  id: string;
  rated: boolean;
  speed: string;
  perf: string;
  players: { white: { name?: string; rating?: number }; black: { name?: string; rating?: number } };
  winner?: 'white' | 'black';
  moves: string;
  createdAt: number;
  status: string;
}

export async function fetchUserGames(username: string, max = 50, perfType?: string): Promise<LichessGameInfo[]> {
  try {
    const token = getToken();
    if (!token) return [];
    const params = new URLSearchParams({ max: String(max), moves: 'true' });
    if (perfType) params.set('perfType', perfType);
    const url = `${API_BASE}/games/user/${encodeURIComponent(username)}?${params}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    // Response is NDJSON (newline-delimited JSON)
    const text = await res.text();
    const games: LichessGameInfo[] = [];
    for (const line of text.split('\n').filter(Boolean)) {
      try {
        const g = JSON.parse(line);
        games.push({
          id: g.id,
          rated: g.rated,
          speed: g.speed,
          perf: g.perf,
          players: g.players,
          winner: g.winner,
          moves: g.moves,
          createdAt: g.createdAt,
          status: g.status,
        });
      } catch { /* skip malformed lines */ }
    }
    return games;
  } catch {
    return [];
  }
}
