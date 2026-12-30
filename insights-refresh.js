importScripts('hash.js');
// Separate from the dashboard so classification never blocks navigation.
importScripts('rules.js','book.js','review.js','badges.js','recording-info.js',
  'local-search.js','insights-data.js','insights-import.js');
let worker,search;
function cached(game){
  if(!game.evidence)return;
  try{
    const rows=JSON.parse(game.evidence);
    if(rows.length!==game.moves.length)return;
    const scores=rows.map(row=>{
      const lines=row.map(([cp,mate,depth,moves,engine,acceptances,testedMove])=>{
        if(!(Number.isFinite(cp)||Number.isInteger(mate)) || !Array.isArray(moves) ||
           !moves.length || moves.some(m=>!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)))throw Error();
        return {cp,mate,depth,moves,engine,acceptances,testedMove};
      });
      if(!lines.length)throw Error();
      return {...lines[0],lines};
    });
    const {cp,mate}=game.moves.at(-1);
    if(cp==null&&mate==null)return;
    return [...scores,{cp,mate}];
  }catch{return undefined;}
}
onmessage=async({data:{game,accounts,fresh}})=>{
  try{
    const scores=fresh===true?undefined:cached(game);
    if(!scores && fresh!==true){postMessage({missing:true});return;}
    // A saved ply already contains the full position. Avoid replaying the
    // complete game just to obtain the next FEN and capture flag.
    const plies=game.moves.map((m,i)=>{
      const next=game.moves[i+1];
      if(!next)return new ReviewChess(m.fen).move(m.lan);
      const move={...m,before:m.fen,after:next.fen,to:m.lan.slice(2,4),captured:m.san.includes('x')};
      if(!scores && move.captured){
        const board=new ReviewChess(m.fen);
        move.piece=board.get(m.lan.slice(0,2))?.type;
        move.captured=board.get(move.to)?.type||'p';
      }
      return move;
    });
    if(!scores && !worker){
      worker=new Worker('stockfish.js');
      search=createLocalSearch(worker);
    }
    const job={parsed:{id:game.id,info:game,plies},scores,worker,search,fresh,deep:game.deep,signal:new AbortController().signal};
    const result=await insightImport.pgn('saved',text=>postMessage({text}),accounts,job);
    if(!result?.moves)throw Error('Could not replay this game.');
    postMessage({result:{...result,savedAt:game.savedAt,verified:game.verified},reused:!!scores});
  }catch(e){
    worker?.terminate();worker=search=null;
    postMessage({error:e.message});
  }
};
