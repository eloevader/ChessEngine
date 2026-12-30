// One worker per page. Stop superseded searches before accepting a new PV.
let worker,ready=false,current,pending;
function send(s){worker.postMessage(s)}
function pump(){
 if(!ready||current||!pending)return;
 current=pending;pending=null;
 const {fen,variant,skill,multi,ms}=current;
 send('setoption name UCI_Chess960 value '+(variant==='960'));
 send('setoption name MultiPV value '+multi);
 send('setoption name Skill Level value '+skill);
 send('position fen '+fen);
 send('go movetime '+ms);
}
function init(){
 worker=new Worker('stockfish.js');
 worker.onerror=()=>{
   const task=pending||current;
   worker.terminate();worker=null;ready=false;current=pending=null;
   task?.fail(Error('Stockfish failed to load. Reload the page to retry.'));
 };
 worker.onmessage=({data})=>{
   const s=String(data);
   if(s==='uciok'){send('setoption name Hash value 16');send('isready')}
   if(s==='readyok'){ready=true;pump()}
   if(!current)return;
   if(s.startsWith('bestmove ')){
     const job=current;current=null;
     job.done({best:s.split(' ')[1],lines:job.lines.filter(Boolean)});
     pump();return;
   }
   const m=s.match(/^info depth (\d+).*?multipv (\d+) score (cp|mate) (-?\d+).*? pv (.+)$/);
   if(!m||/bound/.test(s))return;
   const sign=current.fen.split(' ')[1]==='w'?1:-1;
   current.lines[m[2]-1]={depth:+m[1],[m[3]]:sign*Number(m[4]),moves:m[5].trim().split(/\s+/)};
 };
 send('uci');
}
export function stop(){
 pending?.done(null);pending=null;
 if(current){current.done(null);send('stop')}
}
export function search(fen,variant,{ms=500,multi=1,skill=20}={}){
 stop();
 if(!worker)init();
 return new Promise((done,fail)=>{pending={fen,variant,ms,multi,skill,done,fail,lines:[]};pump()});
}
