import { Chess } from 'chess.js';

export interface ImportResult {
  moves: string[];
  headers: Record<string, string>;
  fen?: string;
}

/** Parse a PGN string and return the moves and headers. */
export function importPgn(pgn: string): ImportResult | null {
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    const history = c.history();
    const headers: Record<string, string> = {};
    const hdr = c.header() as Record<string, string>;
    for (const key of Object.keys(hdr)) {
      headers[key] = String(hdr[key]);
    }
    return { moves: history, headers };
  } catch {
    return null;
  }
}

/** Import a single FEN position. Returns empty move list with the FEN set. */
export function importFen(fen: string): ImportResult | null {
  try {
    const c = new Chess(fen);
    return { moves: [], headers: {}, fen: c.fen() };
  } catch {
    return null;
  }
}

/** Generate PGN from move history and optional headers. */
export function exportPgn(
  moves: string[],
  headers?: Record<string, string>,
): string {
  const c = new Chess();
  for (const san of moves) {
    try {
      c.move(san);
    } catch {
      break;
    }
  }
  if (headers) {
    for (const [key, val] of Object.entries(headers)) {
      if (val) c.header(key, val);
    }
  }
  return c.pgn();
}

/** Generate FEN from move history at a given ply. */
export function fenAtPly(moves: string[], ply: number): string {
  const c = new Chess();
  for (let i = 0; i < ply && i < moves.length; i++) {
    try {
      c.move(moves[i]);
    } catch {
      break;
    }
  }
  return c.fen();
}
