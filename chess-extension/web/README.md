# Chess Insights web

Run `npm ci`, `npm run build`, then `npm start` from this directory with Node 22 or later. Build from within the extension checkout. The build reads the shared review, Insights, practice, and art files from its parent directory. Run `npm test` with Chrome installed after building.

## Mobile access

Use Start-Mobile.cmd on Windows to serve only the built dist directory on your local network. Use a trusted private network. The launcher listens on all interfaces and prints the available URLs. Open the Ethernet or Wi-Fi address on your phone. Keep the window open and stop it with Ctrl+C. To bind one interface instead, set HOST_IP to its address and run npm start. PORT defaults to 4178.

For independent hosting serve the contents of web/dist at a static HTTPS origin with application/wasm for .wasm files. Keep the worker scripts on the same origin. Preserve dependency notices and provide the corresponding source for GPL components when distributing. Stockfish 19 Lite single-thread comes from the stockfish npm package and chessops handles rules.

## Data and play

Settings, saved play and Insights belong to the current browser and origin. Changing host or port creates a separate store. Back up Insights before clearing browser data. Use the extension backup or a finished standard PGN to import games. Public history imports need network access and depend on the site's API and cross-origin policy. Keep the page open during imports.

Bot presets use Stockfish with adjustable strength, without an Elo guarantee. Games are untimed. Queue up to ten premoves while the computer thinks. An illegal premove cancels the rest. Castle in Chess960 by moving the king onto its rook. Engine analysis supports both variants. Move classification and Insights imports are for standard chess.

## Training, studies and broadcasts

Puzzles uses the public Lichess daily and mixed puzzle feeds. Rush runs for 3 or 5 minutes with three misses allowed before the run ends. Streak stops on the first miss. Records are local. Watch prioritizes ongoing Lichess broadcasts and checks the selected round every six seconds while visible. Back and Next pause following, and Follow jumps to the newest move. Chess.com Events opens separately.

In Analyze, use Studies to save a named chapter with variations. Write notes at individual positions and use Save chapter before leaving. Chapters live in this browser separately from Insights backups.

Time controls are minutes plus seconds per move. Timed games disable takebacks and the active clock continues when leaving the page. Unlimited is the default.

## Board controls and Watch

Open the gear to configure destinations, click or drag input, highlights, annotations, animation, engine arrows and classification badges. Threats are calculated by giving the opponent a hypothetical turn without en passant. This is unavailable while in check. Review line classifies the selected standard line.

Watch uses Lichess broadcast metadata and PGNs. The schedule uses browser local time. Standings initially count loaded rounds. Include all played rounds fetches remaining broadcast results sequentially. This points table excludes byes and tie-breaks. Use the official standings link where available. Missing portraits and event art fall back to initials and chess art. Bird’s view shows the highest rated pairings with unfinished games first. Clock estimates use PGN clock annotations and elapsed time since observing the position. No estimate is made when clock data is missing.

On a playable board, type a move such as e4, Nf3, e2e4 or a7a8q and press Enter. While the promotion picker is open use Q, R, B or N. In Watch, use the left and right arrows to replay moves. A move on a single broadcast board starts a private variation. Use Back to live to return. Bird’s view can show evaluation bars using broadcast evaluations and local Stockfish when needed.

Daily and Streak mistakes open analysis. Before mistake returns to the decision point. Rush and Streak keep an attempt trail for the current run.

## GitHub Pages

Run node build.mjs --pages to generate web/pages. Overlay that directory on the gh-pages branch, preserving the original analyzer as analyzer.html and its asset directories. The Pages build separates the site's audio files from the original analyzer's similarly named files. The classic analyzer link is in Board settings.
