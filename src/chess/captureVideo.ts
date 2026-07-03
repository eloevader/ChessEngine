import { Chess } from 'chess.js';
import type { MoveTag } from './classifier';

const LIGHT = '#F0D9B5';
const DARK = '#B58863';
const SQUARE_SIZE = 60;
const BOARD_SIZE = SQUARE_SIZE * 8;
const FPS = 30;

const PIECE_UNICODE: Record<string, Record<string, string>> = {
  w: { k: '\u2654', q: '\u2655', r: '\u2656', b: '\u2657', n: '\u2658', p: '\u2659' },
  b: { k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F' },
};

const CATEGORY_SLOW: MoveTag[] = ['mistake', 'great', 'brilliant', 'blunder'];
const SLOW_MS = 1500;
const FAST_MS = 500;
const ANIM_MS = 300;

export interface CaptureOptions {
  moves: string[];
  tagByPly: Map<number, MoveTag>;
  startPly: number;
  endPly: number;
  reviewSide: 'w' | 'b';
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function drawBoard(ctx: CanvasRenderingContext2D, board: ReturnType<Chess['board']>, orientation: 'w' | 'b') {
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const displayRow = orientation === 'w' ? 7 - row : row;
      const displayCol = orientation === 'w' ? col : 7 - col;
      const x = displayCol * SQUARE_SIZE;
      const y = displayRow * SQUARE_SIZE;
      ctx.fillStyle = (row + col) % 2 === 0 ? LIGHT : DARK;
      ctx.fillRect(x, y, SQUARE_SIZE, SQUARE_SIZE);
      const piece = board[row][col];
      if (piece) {
        ctx.font = `${SQUARE_SIZE * 0.8}px serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#000';
        ctx.fillText(PIECE_UNICODE[piece.color][piece.type], x + SQUARE_SIZE / 2, y + SQUARE_SIZE / 2 + 2);
      }
    }
  }
}

function drawHighlight(ctx: CanvasRenderingContext2D, col: number, row: number) {
  ctx.fillStyle = 'rgba(255, 255, 0, 0.35)';
  ctx.fillRect(col * SQUARE_SIZE, row * SQUARE_SIZE, SQUARE_SIZE, SQUARE_SIZE);
  ctx.strokeStyle = 'rgba(255, 200, 0, 0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(col * SQUARE_SIZE + 1, row * SQUARE_SIZE + 1, SQUARE_SIZE - 2, SQUARE_SIZE - 2);
}

function squareToCoords(sq: string, orientation: 'w' | 'b'): { col: number; row: number } {
  const file = sq.charCodeAt(0) - 97;
  const rank = parseInt(sq[1], 10) - 1;
  const col = orientation === 'w' ? file : 7 - file;
  const row = orientation === 'w' ? 7 - rank : rank;
  return { col, row };
}

function drawPieceAt(ctx: CanvasRenderingContext2D, color: string, type: string, px: number, py: number, size?: number) {
  const s = size || SQUARE_SIZE;
  ctx.font = `${s * 0.8}px serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#000';
  ctx.fillText(PIECE_UNICODE[color][type], px, py + 2);
}

function eraseSquare(ctx: CanvasRenderingContext2D, col: number, row: number) {
  ctx.fillStyle = (row + col) % 2 === 0 ? LIGHT : DARK;
  ctx.fillRect(col * SQUARE_SIZE, row * SQUARE_SIZE, SQUARE_SIZE, SQUARE_SIZE);
}

async function animateMove(
  ctx: CanvasRenderingContext2D,
  chess: Chess,
  move: { from: string; to: string; color: string; piece: string; captured?: string; promotion?: string },
  orientation: 'w' | 'b',
  durationMs: number,
) {
  const fromC = squareToCoords(move.from, orientation);
  const toC = squareToCoords(move.to, orientation);
  const startX = fromC.col * SQUARE_SIZE + SQUARE_SIZE / 2;
  const startY = fromC.row * SQUARE_SIZE + SQUARE_SIZE / 2;
  const endX = toC.col * SQUARE_SIZE + SQUARE_SIZE / 2;
  const endY = toC.row * SQUARE_SIZE + SQUARE_SIZE / 2;

  const boardState = chess.board();
  const piece = { color: move.color, type: move.promotion || move.piece };
  const frames = Math.max(1, Math.round((durationMs / 1000) * FPS));

  for (let f = 0; f <= frames; f++) {
    const t = f / frames;
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;

    drawBoard(ctx, boardState, orientation);
    eraseSquare(ctx, fromC.col, fromC.row);
    if (move.captured) eraseSquare(ctx, toC.col, toC.row);
    drawHighlight(ctx, toC.col, toC.row);

    const px = startX + (endX - startX) * eased;
    const py = startY + (endY - startY) * eased;
    drawPieceAt(ctx, piece.color, piece.type, px, py);

    await sleep(1000 / FPS);
  }

  try {
    chess.move({ from: move.from as any, to: move.to as any, promotion: move.promotion as any });
  } catch {
    // fallback
  }
}

export async function captureGameVideo(options: CaptureOptions): Promise<Blob | null> {
  const { moves, tagByPly, startPly, endPly, reviewSide } = options;

  const chess = new Chess();
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_SIZE;
  canvas.height = BOARD_SIZE;
  const ctx = canvas.getContext('2d')!;

  for (let i = 0; i < startPly; i++) {
    try { chess.move(moves[i]); } catch { break; }
  }

  const moveTimings: number[] = [];
  let totalMs = 0;
  for (let ply = startPly; ply < endPly && ply < moves.length; ply++) {
    const tag = tagByPly.get(ply + 1);
    const base = tag && CATEGORY_SLOW.includes(tag) ? SLOW_MS : FAST_MS;
    moveTimings.push(base);
    totalMs += base;
  }

  if (totalMs > 60000 && moveTimings.length > 0) {
    const scale = 60000 / totalMs;
    for (let i = 0; i < moveTimings.length; i++) {
      moveTimings[i] = Math.max(100, Math.round(moveTimings[i] * scale));
    }
  }

  const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  let mimeType = '';
  for (const mt of mimeTypes) {
    if (MediaRecorder.isTypeSupported(mt)) { mimeType = mt; break; }
  }
  if (!mimeType) return null;

  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  drawBoard(ctx, chess.board(), reviewSide);
  await sleep(100);
  recorder.start();

  try {
    for (let idx = 0; idx < moveTimings.length; idx++) {
      const ply = startPly + idx;
      const moveSan = moves[ply];
      if (!moveSan) break;

      const verboseMoves = chess.moves({ verbose: true }) as any[];
      const matched = verboseMoves.find((m: { san: string }) => m.san === moveSan);
      if (!matched) break;

      const animDuration = Math.min(moveTimings[idx], ANIM_MS);
      const displayDuration = moveTimings[idx] - animDuration;

      await animateMove(ctx, chess, matched, reviewSide, animDuration);
      drawBoard(ctx, chess.board(), reviewSide);

      if (displayDuration > 0) {
        await sleep(displayDuration);
      }
    }

    await sleep(1000);
  } finally {
    recorder.stop();
  }

  return new Promise((resolve) => {
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType });
      resolve(blob);
    };
  });
}
