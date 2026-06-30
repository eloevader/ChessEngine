import type { LichessGameFull, GameStateEvent } from '../types/lichess';

const BOARD_API = 'https://lichess.org/api/board/game/stream';

export function streamGameEvents(
  gameId: string,
  onGameFull: (data: LichessGameFull) => void,
  onGameState: (data: GameStateEvent) => void,
  onError: (err: Error) => void,
): AbortController {
  const controller = new AbortController();
  const token = localStorage.getItem('lichess_access_token');

  if (!token) {
    onError(new Error('Not authenticated'));
    return controller;
  }

  async function connect() {
    try {
      const res = await fetch(`${BOARD_API}/${gameId}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('Stream connection failed:', res.status, body, `for game ${gameId}`);
        onError(new Error(`Stream error: ${res.status}`));
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) {
        onError(new Error('No response body'));
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const data = JSON.parse(line);
            if (data.type === 'gameFull') {
              onGameFull(data as LichessGameFull);
            } else if (data.type === 'gameState') {
              onGameState(data as GameStateEvent);
            }
          } catch {
            // skip malformed lines
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        onError(err as Error);
      }
    }
  }

  connect();
  return controller;
}
