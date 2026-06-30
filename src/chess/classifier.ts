export type MoveTag =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'excellent'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'miss'
  | 'mistake'
  | 'blunder'
  | '?';

export interface MoveEval {
  cpAfter: number;
  mateAfter: number | null;
  cpBefore: number;
  bestMove: string | null;
  bestCp: number | null;
  wasOnlyGoodMove: boolean;
  isSacrifice: boolean;
  topLinesCp?: number[];
}

export interface ClassifiedMove {
  tag: MoveTag;
  score: number;
  description: string;
}

export interface ClassifiedPly {
  ply: number;
  san: string;
  fen: string;
  eval: MoveEval | null;
  classification: ClassifiedMove;
  book: { inBook: boolean; opening: string | null };
  isCheck: boolean;
  isMating: boolean;
}

export function countMaterial(fen: string): number {
  const board = fen.split(' ')[0];
  let white = 0, black = 0;
  for (const ch of board) {
    if (ch === '/') continue;
    if (ch >= '1' && ch <= '8') continue;
    const val = ch.toLowerCase() === 'p' ? 1 : ch.toLowerCase() === 'n' ? 3 : ch.toLowerCase() === 'b' ? 3 : ch.toLowerCase() === 'r' ? 5 : ch.toLowerCase() === 'q' ? 9 : 0;
    if (val === 0) continue;
    if (ch === ch.toUpperCase()) white += val;
    else black += val;
  }
  return white - black;
}

function moverLostMaterial(fenBefore: string, fenAfter: string): boolean {
  const matBefore = countMaterial(fenBefore);
  const matAfter = countMaterial(fenAfter);
  const movedWhite = fenBefore.split(' ')[1] === 'w';
  const matDelta = matAfter - matBefore;
  return movedWhite ? matDelta < -1 : matDelta > 1;
}

const BOOK_OPENINGS: Array<{ name: string; moves: string[] }> = [
  { name: "King's Pawn", moves: ['e4'] },
  { name: "Queen's Pawn", moves: ['d4'] },
  { name: 'Italian', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { name: 'Ruy López', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { name: 'Sicilian Najdorf', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { name: 'Sicilian Dragon', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'] },
  { name: 'French', moves: ['e4', 'e6'] },
  { name: 'Caro-Kann', moves: ['e4', 'c6'] },
  { name: "Queen's Gambit", moves: ['d4', 'd5', 'c4'] },
  { name: 'King\u2019s Indian', moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { name: "King's Indian Attack", moves: ['Nf3', 'd5', 'g3'] },
  { name: 'London System', moves: ['d4', 'd5', 'Nf3', 'Nf6', 'Bf4'] },
  { name: 'Catalan', moves: ['d4', 'Nf6', 'c4', 'e6', 'g3'] },
  { name: 'English', moves: ['c4'] },
  { name: 'Reti', moves: ['Nf3', 'd5', 'c4'] },
];

export function isBookMove(sanHistory: string[]): { inBook: boolean; opening: string | null } {
  if (sanHistory.length === 0) return { inBook: false, opening: null };
  let bestOpening: string | null = null;
  let bestLen = 0;
  for (const op of BOOK_OPENINGS) {
    if (sanHistory.length > op.moves.length) continue;
    let match = true;
    for (let i = 0; i < sanHistory.length; i++) {
      const a = sanHistory[i].replace(/[+#!?]+$/g, '');
      const b = op.moves[i].replace(/[+#!?]+$/g, '');
      if (a !== b) { match = false; break; }
    }
    if (match && op.moves.length > bestLen) {
      bestLen = op.moves.length;
      bestOpening = op.name;
    }
  }
  if (bestOpening === null) return { inBook: false, opening: null };
  if (bestLen <= sanHistory.length) return { inBook: false, opening: bestOpening };
  return { inBook: true, opening: bestOpening };
}

export function classifyMove(args: {
  evalBefore: number | null;
  evalAfter: number | null;
  mateBefore?: number | null;
  mateAfter?: number | null;
  fenBefore: string;
  fenAfter: string;
  topLinesCp?: number[];
}): ClassifiedMove {
  const { evalBefore, evalAfter, mateBefore, mateAfter, fenBefore, fenAfter, topLinesCp } = args;

  if (evalBefore === null || evalAfter === null) {
    return { tag: '?', score: 0, description: 'Not enough data' };
  }

  const playerIsWhite = fenBefore.split(' ')[1] === 'w';
  const myBefore = playerIsWhite ? evalBefore : -evalBefore;
  const myAfter = playerIsWhite ? evalAfter : -evalAfter;
  const cpl = myBefore - myAfter;
  const hungPiece = moverLostMaterial(fenBefore, fenAfter);

  // Mate from the player's perspective.
  const myMateBefore = (mateBefore === null || mateBefore === undefined) ? null : (playerIsWhite ? mateBefore : -mateBefore);
  const playerInMate = myMateBefore !== null && myMateBefore < 0;

  // Multi-PV gap. topLinesCp is stored from White's perspective but the
  // lines are sorted for the side to move.  Use absolute value so the
  // magnitude is always correct regardless of perspective.
  let gapToSecond: number | null = null;
  if (topLinesCp && topLinesCp.length >= 2) {
    const a = topLinesCp[0];
    const b = topLinesCp[1];
    if (a !== undefined && b !== undefined) gapToSecond = Math.abs(a - b);
  }
  // In mate positions the engine sends score mate N (no score cp), so
  // topLinesCp entries are all 0 and the raw gap is 0.  Treat the gap as
  // large when the player has a forced mate (the best line is clearly
  // superior).  playerInMate already blocks Great/Brilliant for the
  // opposite case (being mated).
  const hasMateGap = myMateBefore !== null && myMateBefore !== 0 && !playerInMate;
  const hasBigGap = (gapToSecond !== null && gapToSecond >= 50) || hasMateGap;

  // Categories checked from WORST → BEST (first match wins).

  // --- Worst ---
  // Blunder: hung a piece AND lost position
  if (hungPiece && myAfter <= -150) {
    return { tag: 'blunder', score: -1, description: 'Blunder — hung a piece.' };
  }

  // Miss: went from winning (≥150cp) to drawish (|myAfter| ≤ 50cp)
  if (myBefore >= 150 && Math.abs(myAfter) <= 50) {
    return { tag: 'miss', score: -2, description: 'Miss — threw away a winning position.' };
  }

  // Mistake: dropped from drawish to losing, or large CPL (≥150cp)
  if (Math.abs(myBefore) <= 50 && myAfter <= -150) {
    return { tag: 'mistake', score: 0, description: 'Mistake — went from drawish to losing.' };
  }
  if (cpl >= 150) {
    if (hungPiece) {
      return { tag: 'blunder', score: -1, description: 'Blunder — hung a piece.' };
    }
    return { tag: 'mistake', score: 0, description: `Mistake — lost ${cpl.toFixed(0)} cp.` };
  }

  // --- Moderate ---
  // Inaccuracy: moderate CPL (≥50cp)
  if (cpl >= 50) {
    return { tag: 'inaccuracy', score: 1, description: `Inaccuracy — lost ${cpl.toFixed(0)} cp.` };
  }

  // Good: mild CPL (≥30cp)
  if (cpl >= 30) {
    return { tag: 'good', score: 3, description: 'Good — solid move.' };
  }

  // --- Best categories (cpl < 30) ---
  // Brilliant: sacrifice + critical position + big gap + no forced mate against player
  if (Math.abs(cpl) <= 30 && Math.abs(myBefore) <= 100 && hungPiece && hasBigGap && !playerInMate) {
    return { tag: 'brilliant', score: 6, description: 'Brilliant sacrifice!' };
  }

  // Great: best move, critical position, big gap, no forced mate against player
  if (Math.abs(cpl) <= 30 && Math.abs(myBefore) <= 100 && hasBigGap && !playerInMate) {
    return { tag: 'great', score: 5, description: 'Great — precisely found the only good move.' };
  }

  // Excellent: very tight CPL (≤10cp)
  if (Math.abs(cpl) <= 10) {
    return { tag: 'excellent', score: 3.5, description: 'Excellent — very close to the best.' };
  }

  // Best: small CPL (≤30cp, anything left)
  return { tag: 'best', score: 4, description: 'Best move.' };
}
