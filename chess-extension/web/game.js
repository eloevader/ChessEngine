import {Chess,castlingSide,normalizeMove} from 'chessops/chess';
import {parseFen,makeFen} from 'chessops/fen';
import {makeSan,parseSan} from 'chessops/san';
import {parsePgn,startingPosition} from 'chessops/pgn';
import {makeSquare,makeUci,kingCastlesTo,opposite} from 'chessops/util';
import {attacks} from 'chessops/attacks';

export function initial960(id){
 if(!Number.isInteger(id)||id<0||id>959)throw Error('Choose a position from 0 to 959.');
 const row=Array(8).fill('');
 row[2*(id%4)+1]='B';id=Math.floor(id/4);
 row[2*(id%4)]='B';id=Math.floor(id/4);
 const empty=()=>row.flatMap((p,i)=>p?[]:[i]);
 row[empty()[id%6]]='Q';id=Math.floor(id/6);
 const spaces=empty();
 for(let i=0;i<4;i++)for(let j=i+1;j<5;j++)if(id--===0)row[spaces[i]]=row[spaces[j]]='N';
 empty().forEach((file,i)=>row[file]='RKR'[i]);
 const rank=row.join('');
 return position(rank.toLowerCase()+'/pppppppp/8/8/8/8/PPPPPPPP/'+rank+' w KQkq - 0 1');
}
export const position=fen=>Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
export const fen=p=>makeFen(p.toSetup());
export function root(pos=Chess.default()){return {pos,children:[],ply:0}}
export function advance(node,move,variant){
 const p=node.pos;
 if(!move||!p.isLegal(move))throw Error('Illegal move');
 const castle=castlingSide(p,move);
 const destination=castle?kingCastlesTo(p.turn,castle):move.to;
 const code=makeUci(variant==='960'?normalizeMove(p,move):{...move,to:destination});
 const prior=node.children.find(n=>n.code===code);
 if(prior)return prior;
 const pos=p.clone();pos.play(move);
 const child={pos,parent:node,children:[],code,san:makeSan(p,move),ply:node.ply+1,
  last:[makeSquare(move.from),makeSquare(destination)],number:p.fullmoves+(p.turn==='white'?'.':'...')};
 node.children.push(child);return child;
}
export function load(text,custom){
 text=text.trim();
 if(!text)throw Error('Enter a FEN or PGN.');
 if(!text.startsWith('[')&&text.split(/\s/)[0].split('/').length===8)
  return {node:root(position(text)),variant:custom?'960':'standard'};
 const game=parsePgn(text)[0];
 if(!game)throw Error('No game found.');
 const first=startingPosition(game.headers).unwrap();
 if(first.rules!=='chess')throw Error('Use standard chess or Chess960.');
 const variant=custom||/960|fischer/i.test(game.headers.get('Variant')||'')?'960':'standard';
 let node=root(first);
 for(const {san} of game.moves.mainline())node=advance(node,parseSan(node.pos,san),variant);
 if(!node.ply)throw Error('No legal moves found.');
 recordEnding(node,game.headers);
 return {node,variant};
}
export function path(node){
 const out=[];for(let n=node;n;n=n.parent)out.push(n);
 return out.reverse();
}
export function outcome(node){
 const pos=node.pos,result=pos.outcome();
 if(result)return result.winner?result.winner+' wins by checkmate':'Draw · '+(pos.isStalemate()?'stalemate':'insufficient material');
 if(pos.halfmoves>=100)return 'Draw · fifty-move rule';
 const key=n=>fen(n.pos).split(' ').slice(0,4).join(' ');
 const target=key(node);let count=0;
 for(let n=node;n;n=n.parent)if(key(n)===target&&++count===3)return 'Draw · repetition';
}
export function premoveDests(p,color,variant='standard'){
 const map=new Map();
 for(const from of p.board[color]){
  const piece=p.board.get(from);
  const options=new Set(attacks(piece,from,p.board.occupied));
  if(piece.role==='pawn'){
   const d=color==='white'?8:-8;
   options.add(from+d);
   if((from>>3)===(d>0?1:6))options.add(from+d*2);
  }
  // A friendly piece may be captured before our turn. Only diagonal
  // pawn moves can recapture, and the king can never be a target.
  const dest=[...options].filter(to=>to>=0&&to<64&&!p.board.king.has(to)&&
    (!p.board[color].has(to)||piece.role!=='pawn'||from%8!==to%8));
  if(piece.role==='king')for(const side of ['a','h']){
    const rook=p.castles.rook[color][side];
    if(rook==null||!p.board[color].has(rook)||!p.board.rook.has(rook))continue;
    if(p.castles.path[color][side].intersects(p.board.occupied))continue;
    if(!dest.includes(rook))dest.push(rook);
    if(variant!=='960')dest.push(kingCastlesTo(color,side));
  }
  map.set(makeSquare(from),dest.map(makeSquare));
 }
 return map;
}
export function projected(pos,queue,color){
 const p=pos.clone();
 let valid=0;
 for(const move of queue){
   // A reply may have captured the source of a later premove.
   if(!p.board[color].has(move.from))break;
   p.turn=color;
   // Chessops interprets a king moving onto any friendly piece as
   // castling. Remove the prospective victim in the preview only.
   if(p.board[color].has(move.to)){
     const castle=p.board.king.has(move.from)&&Object.values(p.castles.rook[color]).includes(move.to);
     if(!castle){
       p.castles.discardRook(move.to);
       p.board.take(move.to);
     }
   }
   p.play(move);valid++;
 }
 p.turn=opposite(color);
 return {position:p,valid};
}

export function recordEnding(node,headers){
 const score=headers.get('Result');
 if(['1-0','0-1','1/2-1/2'].includes(score))node.ending={score,reason:headers.get('Termination')||''};
}

// Results belong to the position where play stopped, never to its variations.
export function gameResult(node){
 const actual=outcome(node);
 const declared=node.ending;
 if(!actual&&!declared)return;
 const score=actual?(actual.startsWith('white')?'1-0':actual.startsWith('black')?'0-1':'1/2-1/2'):declared.score;
 const winner=score==='1-0'?'white':score==='0-1'?'black':null;
 const reason=actual||declared.reason||'';
 const detail=/checkmate/i.test(reason)?'Checkmate':/insufficient/i.test(reason)?'Insufficient material':
   /stalemate/i.test(reason)?'Stalemate':/repetition/i.test(reason)?'Repetition':/fifty|50.move/i.test(reason)?'50-move rule':
   /resign/i.test(reason)?'Resignation':/time|flag/i.test(reason)?'Time up':/agreement/i.test(reason)?'Agreement':'';
 const title=[score,winner?(winner==='white'?'White wins':'Black wins'):'Draw',detail].filter(Boolean).join(' · ');
 const marks=['white','black'].map(side=>({
   square:node.pos.board.kingOf(side),kind:!winner?'draw':winner===side?'won':'lost',
   icon:!winner?'½':winner===side?'♛':detail==='Checkmate'?'#':detail==='Time up'?'◷':'⚑'
 }));
 return {title,marks,score};
}
