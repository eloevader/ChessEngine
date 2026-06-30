import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { build } from 'esbuild'
import { readdir } from 'fs/promises'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Copy Stockfish 18 lite MULTI-THREADED (the version that supports
// the Threads UCI option and lets the user pick how many cores to use).
// Files are ~7 MB total and need SharedArrayBuffer → we set the
// Cross-Origin-Embedder/Opener-Policy headers in public/_headers.
function stockfishWasmPlugin() {
  const srcDir = resolve(__dirname, 'node_modules/stockfish/bin')
  const outDir = resolve(__dirname, 'public/stockfish')
  const files = ['stockfish-18-lite.js', 'stockfish-18-lite.wasm']
  return {
    name: 'copy-stockfish-wasm',
    buildStart() {
      if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true })
      copyFileSync(resolve(srcDir, files[0]), resolve(outDir, 'stockfish.js'))
      copyFileSync(resolve(srcDir, files[1]), resolve(outDir, 'stockfish.wasm'))
    },
  }
}

// Bundle any Pages Functions in functions/api/*.ts into compiled .js
// files inside dist/functions/api/ so `wrangler pages deploy dist`
// picks them up.  Each .ts becomes a route handler at the matching
// path (e.g. functions/api/lichess-games.ts → /api/lichess-games).
async function bundleFunctions() {
  const functionsDir = resolve(__dirname, 'functions/api');
  const distDir = resolve(__dirname, 'dist/functions/api');
  if (!existsSync(functionsDir)) return;
  if (!existsSync(distDir)) mkdirSync(distDir, { recursive: true });
  const files = (await readdir(functionsDir)).filter((f) => f.endsWith('.ts'));
  for (const f of files) {
    const src = resolve(functionsDir, f);
    const out = resolve(distDir, f.replace(/\.ts$/, '.js'));
    await build({
      entryPoints: [src],
      bundle: true,
      format: 'esm',
      target: 'es2022',
      platform: 'neutral',
      outfile: out,
      logLevel: 'info',
      external: ['__STATIC_CONTENT_MANIFEST'],
    });
  }
}

function pagesFunctionPlugin() {
  return {
    name: 'pages-function-bundler',
    async closeBundle() {
      await bundleFunctions();
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), stockfishWasmPlugin(), pagesFunctionPlugin()],
  base: '/',
  server: {
    headers: {
      'Cross-Origin-Embedder-Policy': 'require-corp',
      'Cross-Origin-Opener-Policy': 'same-origin',
    },
  },
  define: {
    // Build-time version constants. Injected as a string literal so
    // the version.ts module can read them.
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },

})
