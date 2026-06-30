export interface LichessUser {
  id: string;
  username: string;
  perfs: {
    bullet?: { rating: number; games: number };
    blitz?: { rating: number; games: number };
    rapid?: { rating: number; games: number };
    classical?: { rating: number; games: number };
  };
  title?: string;
  createdAt: number;
  online?: boolean;
}

export interface LichessGame {
  id: string;
  rated: boolean;
  variant: string;
  speed: string;
  perf: string;
  createdAt: number;
  status: string;
  players: {
    white: { user?: { id: string; name: string; title?: string }; rating: number };
    black: { user?: { id: string; name: string; title?: string }; rating: number };
  };
  moves: string;
  opening?: { eco: string; name: string };
  winner?: 'white' | 'black';
}

export interface Challenge {
  id: string;
  url: string;
  status: string;
  challenger: { id: string; name: string; title?: string; rating: number };
  destUser: { id: string; name: string; title?: string; rating: number };
  variant: { key: string; name: string };
  rated: boolean;
  speed: string;
  timeControl: { type: string; limit: number; increment: number };
  color: 'white' | 'black' | 'random';
}

export interface BoardGameEvent {
  type: 'gameFull' | 'gameState' | 'chatLine';
  game?: LichessGame;
  state?: GameStateEvent;
}

export interface GameStateEvent {
  type: 'gameState';
  moves: string;
  wtime: number;
  btime: number;
  winc: number;
  binc: number;
  status: string;
  winner?: 'white' | 'black';
}

export interface LichessGameFull {
  id: string;
  variant: { key: string; name: string };
  clock: { initial: number; increment: number };
  speed: string;
  rated: boolean;
  createdAt: number;
  white: { id: string; name: string; title?: string; rating: number };
  black: { id: string; name: string; title?: string; rating: number };
  initialFen: string;
  state: GameStateEvent;
}

export interface PerfType {
  key: string;
  name: string;
  icon: string;
}
