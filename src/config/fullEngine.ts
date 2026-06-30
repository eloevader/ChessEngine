// Future option: if we ever want a deeper Stockfish (e.g. the full SFNNv10
// 113 MB build), it can be hosted on a free cloud provider (Cloudflare R2,
// Bunny CDN, etc.) and imported at runtime.  The Cloudflare R2 free
// tier is the most natural fit since we already use Pages + Workers.
//
// Until then, the lite Stockfish 18 multi-threaded build (7 MB) is
// bundled in public/stockfish/ and served same-origin — which avoids
// the CORS + COEP headaches entirely.
//
// Constants below are kept so a future "import from cloud" toggle can
// reuse the size/format numbers without re-deriving them.
export const FULL_ENGINE_FILES = ['stockfish-18.js', 'stockfish-18.wasm'] as const;
export const FULL_ENGINE_SIZE_BYTES = 113040111; // stockfish-18.js + stockfish-18.wasm
