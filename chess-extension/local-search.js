// One outstanding UCI search per worker. Never combine partial iterations.
globalThis.createLocalSearch = function createLocalSearch(worker) {
  let pending, ready;
  const initialized = new Promise(resolve => { ready = resolve; });
  worker.onmessage = ({data}) => {
    const line = String(data);
    if (line === 'uciok') {
      worker.postMessage('setoption name Hash value 32');
      worker.postMessage('setoption name MultiPV value 3');
      worker.postMessage('isready');
    }
    if (line === 'readyok') ready();
    if (!pending) return;
    if (line.startsWith('bestmove ')) {
      const {complete,rows,resolve} = pending;
      pending = null;
      const lines = complete ?? rows.filter(Boolean);
      resolve(lines.length ? {...lines[0],lines} : null);
      return;
    }
    if (!line.startsWith('info ') || /upperbound|lowerbound/.test(line)) return;
    const depth = Number(line.match(/ depth (\d+)/)?.[1]);
    const rank = Number(line.match(/ multipv (\d+)/)?.[1] ?? 1);
    const score = line.match(/ score (cp|mate) (-?\d+)/);
    const pv = line.split(' pv ')[1];
    if (!depth || !score || !pv || rank > 3) return;
    if (rank === 1) pending.rows = [];
    if (rank > 1 && pending.rows[rank-2]?.depth !== depth) return;
    const row = {engine:'sf19-full',depth,cp:null,mate:null,moves:pv.trim().split(/\s+/).slice(0,10)};
    row[score[1]] = Number(score[2])*pending.sign;
    pending.rows[rank-1] = row;
    if (rank === 3) pending.complete = pending.rows.slice();
  };
  worker.postMessage('uci');
  return async (fen,deep,budget) => {
    await initialized;
    if (pending) throw Error('Concurrent Stockfish search');
    return new Promise(resolve => {
      pending = {resolve,sign:fen.split(' ')[1]==='w'?1:-1,rows:[]};
      worker.postMessage('position fen '+fen);
      const ms=budget===450 || budget===850 ? budget : 1500;
      worker.postMessage(deep ? 'go depth 22 movetime '+ms : 'go depth 16 movetime 120');
    });
  };
};
