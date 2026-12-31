import {premoveSound,boardEffects} from './effects.js';
import {Chess} from 'chessops/chess';
import {keyboard,promotionIcon,centerPicker,handlePromotion} from './controls.js';
import {makeSan,parseSan} from 'chessops/san';
import {chessgroundDests} from 'chessops/compat';
import {parseUci,parseSquare,makeSquare,opposite} from 'chessops/util';
import {initial960,root,advance,fen,load,path,outcome,gameResult,premoveDests,projected,position} from './game.js';
import {stop,search} from './engine.js';

import {activities,library} from './extra.js';
let clock=null,activity,study,broadcastGame,puzzleReview=false;
const $=id=>document.getElementById(id);
const bots=[
 ['Pip','🐣','#f3d292',1,'Learning the basics'],
 ['Fern','🦊','#edac88',4,'Plays a lively game'],
 ['Sage','🦉','#a6d3c1',7,'A patient opponent'],
 ['Engine','♜','#b2bce6',10,'Stockfish at full strength']
];
const prefs={theme:'wood',coords:true,legal:true,premoves:true,sounds:true,animation:'normal',inputMode:'both',lastMove:true,check:true,drawing:true,ghost:true,grades:true,evalBar:true,bestArrow:false,threats:false,queen:false,multi:'3',duration:'1500',...JSON.parse(localStorage.getItem('boardSettings')||'{}')};
if(typeof prefs.animation==='boolean')prefs.animation=prefs.animation?'normal':'off';
let animated;
const cap=s=>s[0].toUpperCase()+s.slice(1);
const review=createMoveReview(ReviewChess);
const {TAG_LABEL,TAG_COLOR,glyphHtml}=reviewBadges;
let node=root(),mode='setup',variant='standard',side='white',mine='white',orientation='white',opponent=1,level=4;
let queue=[],result='',epoch=0,choice,gameStart=null,resume=null,shown;
const cache=new Map();
let batchToken=0;
const effect=boardEffects(()=>prefs.sounds&&section==='puzzles');
const queueSound=premoveSound(()=>prefs.sounds);
const audio=Object.fromEntries(['Move','Capture','Castle','Check','Checkmate'].map(name=>[name,new Audio('sounds/'+name+'.mp3')]));
function cue(san){
 if(!prefs.sounds)return;
 const a=audio[san.endsWith('#')?'Checkmate':san.endsWith('+')?'Check':san.startsWith('O-O')?'Castle':san.includes('x')?'Capture':'Move'];
 a.currentTime=0;a.play().catch(()=>{});
}
const cg=PracticeBoard.Chessground($('board'),{fen:fen(node.pos),movable:{free:false,events:{after:onMove}},
 premovable:{enabled:false},disableContextMenu:true,blockTouchScroll:true,autoCastle:false,
 events:{select:()=>{}},drawable:{enabled:true}});
function settings(){
 const board=$('board');
 for(const theme of ['wood','green','brown','blue'])board.classList.toggle(theme,prefs.theme===theme);
 $('sound').textContent=prefs.sounds?'Sound on':'Muted';
 for(const k in prefs){
   if(typeof prefs[k]==='boolean')$(k).checked=prefs[k];else $(k).value=prefs[k];
 }
 if(!prefs.premoves)queue=[];
 cg.set({coordinates:prefs.coords,highlight:{lastMove:prefs.lastMove,check:prefs.check},selectable:{enabled:prefs.inputMode!=='drag'},
 draggable:{enabled:prefs.inputMode!=='click',showGhost:prefs.ghost},drawable:{enabled:prefs.drawing},
 animation:{enabled:prefs.animation!=='off',duration:({fast:110,normal:210,slow:460,arcade:240})[prefs.animation]||0},movable:{showDests:prefs.legal}});
 if(!prefs.drawing)cg.setShapes([]);
 cg.redrawAll();
}
for(const k in prefs)$(k).onchange=()=>{
 prefs[k]=typeof prefs[k]==='boolean'?$(k).checked:$(k).value;
 localStorage.setItem('boardSettings',JSON.stringify(prefs));
 settings();render();
 if(k==='evalBar'&&prefs.evalBar&&(mode==='setup'||broadcastGame&&mode==='extra')){const target=node;quickScore(target).then(()=>{if(target===node)meter(target.score)}).catch(e=>$('error').textContent=e.message)}
 if(mode==='analysis'&&['multi','duration','threats','bestArrow'].includes(k))think();
};
$('settings').onclick=()=>$('preferences').showModal();
$('sound').onclick=()=>{$('sounds').click();if(prefs.sounds)cue('e4')};
$('flip').onclick=()=>{orientation=opposite(orientation);render();if(mode==='analysis')meter(node.score)};
function avatar(i){
 const [,icon,color]=bots[i]||['','♙','#c9d6d2'];
 return '<span class="avatar" style="background:'+color+'">'+icon+'</span>';
}
function pickBot(i){
 opponent=i;
 [...$('bots').children].forEach((el,j)=>el.setAttribute('aria-pressed',i===j));
 $('skill').value=bots[i][3];$('skill').oninput();
}
$('skill').oninput=()=>{$('strength').textContent='Level '+$('skill').value+' / 10';if(mode==='setup')render()};
bots.forEach(([name,,,strength,description],i)=>{
 const el=document.createElement('button');el.innerHTML=avatar(i)+name;
 el.title=description+' · Level '+strength;el.onclick=()=>{pickBot(i);render()};$('bots').append(el);
});
function mark(key,value){
 for(const b of document.querySelectorAll('[data-'+key+']'))b.setAttribute('aria-pressed',b.dataset[key]===value);
}
function preview(){
 try{
   node=root(variant==='960'?initial960(Number($('seed').value)):Chess.default());
   gameStart=null;$('error').textContent='';render();think();
 }catch(e){$('error').textContent=e.message}
}
$('shuffle').onclick=()=>{$('seed').value=Math.floor(Math.random()*960);preview()};
$('seed').onchange=preview;
for(const el of document.querySelectorAll('[data-variant]'))el.onclick=()=>{
 variant=el.dataset.variant;mark('variant',variant);$('seedRow').hidden=variant!=='960';
 if(variant==='960')$('shuffle').click();else preview();
};
for(const el of document.querySelectorAll('[data-side]'))el.onclick=()=>{
 side=el.dataset.side;mark('side',side);orientation=side==='random'?'white':side;render();
};
function cancel(){
 queue=[];cg.cancelMove();draw();
}
$('cancel').onclick=cancel;
$('board').addEventListener('contextmenu',e=>{e.preventDefault();if(queue.length)cancel()});
function pieceMark(sq,type,label){
 const el=document.createElement('span');el.className=type;
 const i=parseSquare(sq),x=i%8,y=7-(i>>3);
 el.style.left=((orientation==='white'?x:7-x)*12.5+(type==='badge'?7.4:0))+'%';
 el.style.top=((orientation==='white'?y:7-y)*12.5)+'%';
 el.textContent=label;$('board').append(el);return el;
}
const keys=keyboard($('stage'),()=>mode!=='setup'&&!result&&(mode!=='extra'||activity?.ready)&&!$('promote').open&&!document.querySelector('main').hidden,code=>{
 const waiting=mode==='play'&&node.pos.turn!==mine;
 if(waiting&&!prefs.premoves)return false;
 const p=waiting?shown.clone():shown;
 if(waiting){
   p.turn=mine;p.epSquare=undefined;
   // Parse capture notation against the anticipated target (e.g. Bxa7).
   const capture=code.match(/x([a-h][1-8])/i);
   if(capture){
     const square=parseSquare(capture[1].toLowerCase());
     if(p.board[mine].has(square)&&!p.board.king.has(square))p.board.set(square,{color:opposite(mine),role:'pawn'});
   }
 }
 const m=parseUci(code.toLowerCase())||parseSan(p,code)||parseSan(p,code.replace(/^[kqrbn]/,c=>c.toUpperCase()));
 if(!m||m.from==null||p.board.get(m.from)?.color!==p.turn)return false;
 const from=makeSquare(m.from),to=makeSquare(m.to);
 if(waiting?!premoveDests(shown,mine,variant).get(from)?.includes(to):!p.isLegal(m)&&!(p.board.get(m.from).role==='pawn'&&p.isLegal({...m,promotion:'queen'})))return false;
 if(m.promotion&&(!['queen','knight','bishop','rook'].includes(m.promotion)||p.board.get(m.from).role!=='pawn'||(m.to>=8&&m.to<56)))return false;
 onMove(from,to,m.promotion);return true;
});
function drawResult(){
 const status=$('gameResult');
 const end=mode==='setup'||mode==='extra'&&!broadcastGame?null:gameResult(node);
 status.hidden=!end;
 status.textContent=end?.title||'';
 $('variant').hidden=!!end;
 if(!end)return;
 for(const mark of end.marks){
   if(mark.square==null)continue;
   pieceMark(makeSquare(mark.square),'endMark '+mark.kind,mark.icon).title=end.title;
 }
}
function draw(){
 keys.form.hidden=mode==='setup'||!!result||mode==='extra'&&!activity?.ready;
 const board=$('board'),p=node.pos,waiting=mode==='play'&&p.turn!==mine;
 const enabled=mode==='extra'?activity.ready:mode!=='setup'&&!result&&(!waiting||prefs.premoves);
 shown=p;
 if(waiting&&queue.length){
   const preview=projected(p,queue,mine);
   shown=preview.position;
   queue.length=preview.valid;
 }
 const turn=waiting?mine:p.turn;
 cg.set({fen:fen(shown),orientation,turnColor:turn,lastMove:node.last,check:!queue.length&&p.isCheck()?p.turn:false,
  movable:{free:false,color:enabled?turn:undefined,dests:!enabled?new Map():waiting?premoveDests(shown,mine,variant):chessgroundDests(p,{chess960:variant==='960'})}});
 if(animated!==node&&prefs.animation==='arcade'&&node.last){
   const burst=pieceMark(node.last[1],'pulse','');burst.onanimationend=()=>burst.remove();
 }
 animated=node;
 board.querySelectorAll('.queued,.origin,.badge,.endMark').forEach(el=>el.remove());
 drawResult();
 const highlights=new Map();
 for(const m of queue){
   if(!highlights.has(m.from))highlights.set(m.from,'origin');
   highlights.set(m.to,'queued');
 }
 for(const [square,type] of highlights)pieceMark(makeSquare(square),type,'');
 $('queue').hidden=!queue.length;
 $('queue').firstElementChild.textContent=queue.length+' queued · '+queue.map(m=>makeSquare(m.to)).join(' → ');
 if(mode==='analysis'&&prefs.grades&&node.tag&&node.last){
   const icon=pieceMark(node.last[1],'badge','');
   icon.style.backgroundColor=TAG_COLOR[node.tag];icon.innerHTML=glyphHtml(node.tag,'70%');
 }
}
function onMove(from,to,promote){
 if(mode==='setup'||result)return draw();
 const m={from:parseSquare(from),to:parseSquare(to)};
 const piece=shown.board.get(m.from);
 if(!piece)return draw();
 const queued=mode==='play'&&node.pos.turn!==mine;
 const submit=promotion=>{
   if(promotion)m.promotion=promotion;
   if(queued){
     if(prefs.premoves&&queue.length<10&&piece.color===mine){
       const castle=piece.role==='king'&&Object.values(shown.castles.rook[mine]).includes(m.to);
       if(!castle&&shown.board[mine].has(m.to))m.recapture=true;
       queue.push(m);queueSound();
     }
     draw();
   }else if(node.pos.isLegal(m))play(m);else draw();
 };
 if(piece.role==='pawn'&&(m.to<8||m.to>=56)){
   if(typeof promote==='string')return submit(promote);
   if(prefs.queen)return submit('queen');
   for(const b of $('promote').querySelectorAll('button'))promotionIcon(b,piece.color,b.dataset.key);
   choice=submit;$('promote').showModal();placePicker();
 }else submit();
}
for(const role of ['queen','rook','bishop','knight']){
 const btn=document.createElement('button');btn.dataset.key=role==='knight'?'N':role[0].toUpperCase();
 btn.onclick=()=>{$('promote').close();choice(role)};
 $('promote').querySelector('div').append(btn);
}
function placePicker(){if($('promote').open)centerPicker($('promote'),$('board'))}
window.addEventListener('resize',placePicker);
window.addEventListener('scroll',placePicker,true);
$('promote').onkeydown=e=>handlePromotion(e,$('promote'));
$('promote').oncancel=()=>draw();
function nextNode(n){return n.preferred||n.children[0]}
function jump(n){
 if(!n||mode!=='analysis')return;
 if(n!==node)cue(n===node.parent?node.san:n.san||node.san);
 node=n;render();think();
}
function btn(label,click){
 const b=document.createElement('button');b.textContent=label;b.onclick=click;return b;
}
function showHistory(){
 const box=$('history');box.replaceChildren();$('branches').replaceChildren();
 const route=path(node);let n=node;
 if(mode==='analysis')while(nextNode(n)){n=nextNode(n);route.push(n)}
 box.hidden=route.length<2;
 for(const child of route.slice(1)){
   const white=child.parent.pos.turn==='white';
   if(white||child.ply===1){
     const num=document.createElement('small');num.textContent=child.number;box.append(num);
     if(!white)box.append(document.createElement('span'));
   }
   const b=btn(child.san,()=>jump(child));
   b.disabled=mode!=='analysis';
   b.setAttribute('aria-pressed',child===node);
   if(prefs.grades&&child.tag){
     b.style.color=TAG_COLOR[child.tag];b.title=TAG_LABEL[child.tag];
     const icon=document.createElement('span');icon.className='moveGlyph';icon.style.background=TAG_COLOR[child.tag];
     icon.innerHTML=glyphHtml(child.tag,'72%');b.append(icon);
   }
   box.append(b);
 }
 const sel=box.querySelector('[aria-pressed=true]');
 if(sel)box.scrollTop=sel.offsetTop-box.offsetTop-box.clientHeight/2;
 if(mode==='analysis'&&node.children.length>1)for(const c of node.children)
   $('branches').append(btn('↳ '+c.san,()=>{node.preferred=c;jump(c)}));
 $('first').disabled=$('back').disabled=!node.parent;
 $('last').disabled=$('next').disabled=!nextNode(node);
}
function render(){
 document.body.classList.toggle('exploring',mode==='analysis'&&(puzzleReview||!!broadcastGame));
 if(mode==='extra'){
   $('meter').hidden=!broadcastGame||!prefs.evalBar;
   if(broadcastGame){broadcastGame.players(orientation);meter(node.score);draw();return}
   if(!activity.names)return;
   for(const [id,c] of [['top',opposite(orientation)],['bottom',orientation]])$(id).textContent=activity.names[c];
   draw();return;
 }
 study?.render(node,mode==='analysis');
 const analysis=mode==='analysis',setup=mode==='setup';
 document.title='Chess Insights · '+(analysis?'Analyze':'Play');
 $('playTab').classList.toggle('active',!analysis);$('analysisTab').classList.toggle('active',analysis&&!broadcastGame);
 $('setup').hidden=!setup;$('workspace').hidden=setup;
 $('engine').hidden=$('analysisTools').hidden=$('arrows').hidden=$('meter').hidden=!analysis;
 $('meter').hidden=!puzzleReview&&(!prefs.evalBar||mode==='play'&&!result);
 if(!analysis&&!$('meter').hidden)meter(node.score);
 $('gameTools').hidden=analysis;
 $('resume').hidden=!resume;
 $('from').disabled=node.pos.isEnd();
 $('start').textContent=gameStart?'Start from position':'Start game';
 $('resign').disabled=!!result;$('undo').disabled=!!clock||!node.parent||!!result||(node.ply===1&&mine==='black');
 $('variant').textContent=variant==='960'?'Chess960':'Standard';
 for(const [id,c] of [['top',opposite(orientation)],['bottom',orientation]]){
   const isBot=!analysis&&c!==(setup?(side==='random'?'white':side):mine);
   const name=analysis?cap(c):isBot?bots[opponent][0]:'You';
   $(id).innerHTML=avatar(isBot?opponent:-1)+'<span>'+name+'</span><small>'+(analysis?(!node.ending&&!node.pos.isEnd()&&node.pos.turn===c?'To move':''):(isBot?'Level '+(setup?$('skill').value:level)+' · ':'')+cap(c))+'</small>';
 }
 $('context').textContent=analysis?'POSITION ANALYSIS':'COMPUTER GAME';
 $('turn').textContent=mode==='play'&&result?cap(result):gameResult(node)?.title||(analysis?cap(node.pos.turn)+' to move':node.pos.turn===mine?'Your move':bots[opponent][0]+' is thinking…');
 $('tip').textContent=variant==='960'?'Castle by moving your king onto its rook.':analysis?'Play a line or select an engine move. Step back to try a variation.':prefs.premoves?'Queue moves while the computer thinks. Right-click or tap Clear to cancel.':'Premoves are off.';
 $('reviewLine').hidden=variant==='960'||(!node.parent&&!node.children.length);
 $('comparison').textContent=analysis?node.comparison||'':'';
 $('grade').textContent=analysis&&prefs.grades&&node.tag?node.san+' · '+TAG_LABEL[node.tag]:'';
 if(analysis)$('grade').title=prefs.grades?node.explanation||'':'';
 if(broadcastGame){
   broadcastGame.players(orientation);
   $('variant').textContent='Variation';
   $('context').textContent='BROADCAST ANALYSIS';
 }
 if(puzzleReview){
   $('context').textContent='PUZZLE ANALYSIS';$('variant').textContent='Analysis';
   $('analysisTab').classList.remove('active');
 }
 draw();showHistory();if(mode==='play'&&clock)paintClock();
}
function play(move,executing=false){
 if(mode==='extra')return activity.move(move);
 if(mode==='play'&&clock){
   if(tick())return;
   clock[node.pos.turn]+=clock.inc;clock.at=Date.now();
 }
 if(mode==='play')node.children=[];
 const parent=node;
 node=advance(node,move,variant);
 parent.preferred=node;
 // Space the two actual move sounds without delaying the board or clock.
 if(executing){
   const played=node;
   setTimeout(()=>{if(mode==='play'&&node===played)cue(played.san)},85);
 }else cue(node.san);
 if(mode==='play'){
   result=outcome(node)||'';
   if(result)queue=[];
   if(node.pos.turn===mine&&queue.length){
     // Commit the reply and premove in one paint. The intermediate node
     // remains in history, but would rewind the projected pieces on screen.
     const next=queue.shift();
     const targetReady=!next.recapture||node.pos.board[opposite(mine)].has(next.to);
     if(targetReady&&node.pos.isLegal(next))return play(next,true);
     queue=[];cg.cancelMove();remember();render();
     $('tip').textContent='Queue cleared. The next move became illegal.';
     return;
   }
   remember();
 }
 render();think();
}
function scoreText(s){
 if(!s)return '—';
 return s.mate!=null?(s.mate<0?'−':'')+'M'+Math.abs(s.mate):(s.cp>0?'+':'')+(s.cp/100).toFixed(2);
}
let lastScore;
function meter(s){
 const pending=s?.cp==null&&s?.mate==null;
 if(pending)s=lastScore;
 else lastScore=s;
 $('meter').setAttribute('aria-busy',String(pending));
 const bar=$('meter'),label=bar.lastElementChild;
 const white=s?.mate!=null?(s.mate>0?1:0):1/(1+Math.exp(-.00368208*(s?.cp||0)));
 bar.firstElementChild.style.height=100*white+'%';
 bar.firstElementChild.style.bottom=orientation==='white'?'0':'auto';
 bar.firstElementChild.style.top=orientation==='black'?'0':'auto';
 label.textContent=scoreText(s).replace('+','').replace('-','').replace('−','').replace(/(\.\d)\d$/,'$1');
 label.style.color=white>=.5?'#171b18':'#fff';
 const top=(orientation==='black')===(white>=.5);
 label.style.top=top?'3px':'auto';label.style.bottom=top?'auto':'3px';
}
function lines(rows){
 $('lines').replaceChildren();if(rows[0]){meter(rows[0]);node.score=rows[0]}
 for(const row of rows){
   const copy=node.pos.clone(),moves=[];
   for(const code of row.moves.slice(0,10)){
     const m=parseUci(code);if(!m||!copy.isLegal(m))break;
     moves.push(makeSan(copy,m));copy.play(m);
   }
   if(!moves.length)continue;
   const b=btn(scoreText(row)+'   '+moves.join('  '),()=>play(parseUci(row.moves[0])));
   b.title=moves.join(' ');$('lines').append(b);
 }
 $('depth').textContent=rows[0]?'Depth '+rows[0].depth:'Game over';
}
async function evaluate(p){
 const f=fen(p),key=[f,variant,prefs.multi,prefs.duration].join('|');
 if(cache.has(key))return cache.get(key);
 const res=await search(f,variant,{ms:+prefs.duration,multi:+prefs.multi});
 if(res?.lines.length){if(cache.size>200)cache.delete(cache.keys().next().value);cache.set(key,res.lines)}
 return res?.lines;
}
async function analyze(token){
 const p=node.pos;
 $('lines').replaceChildren();$('depth').textContent='Analyzing…';meter(node.score);
 const over=p.outcome();
 const rows=over?[]:await evaluate(p);
 if(epoch!==token||!rows)return;
 lines(rows);
 if(over){meter(over.winner?{mate:over.winner==='white'?1:-1}:{cp:0});if(over.winner)$('meter').lastElementChild.textContent='#'}
 const arrows=[];
 function arrow(code,brush){
   if(code)arrows.push({orig:code.slice(0,2),dest:code.slice(2,4),brush});
   cg.setAutoShapes(arrows.slice());
 }
 if(prefs.bestArrow)arrow(rows[0]?.moves[0],'green');
 if(prefs.threats&&!over){
   if(p.isCheck())$('danger').textContent='In check · respond to the check first';
   else{
     const pass=p.clone();pass.turn=opposite(p.turn);pass.epSquare=undefined;
     const threat=await evaluate(pass);
     if(epoch!==token)return;
     const code=threat?.[0]?.moves[0],m=code&&parseUci(code);
     if(m&&pass.isLegal(m)){
       arrow(code,'red');$('danger').textContent='If you pass · '+makeSan(pass,m);
     }
   }
 }
 if(!node.parent||variant==='960')return;
 const parent=node.parent;
 const prior=await evaluate(parent.pos);
 if(epoch!==token||!prior?.length)return;
 classify(node,node.verified?.prior===prior?node.verified.lines:prior,rows);
 render();
}
function classify(current,prior,rows){
 const p=current.pos,parent=current.parent;
 const before=prior[0],played=prior.find(r=>r.moves[0]===current.code);
 const positionAfter=rows[0]||(p.isCheckmate()?{mate:0}:{cp:0});
 const after=played?{...played,moves:played.moves.slice(1)}:positionAfter;
 const decision=review({before,after,positionAfter,lines:prior,played:current.code,fenBefore:fen(parent.pos),fenAfter:fen(p),
   previousFen:parent.parent&&fen(parent.parent.pos),
   twoBack:parent.parent?.parent&&{fen:fen(parent.parent.parent.pos),played:parent.parent.code,score:parent.parent.parent.score},
   previousBefore:parent.parent?.score,previousPlayed:parent.code,previousTo:parent.last?.[1]});
 current.tag=current.ply<=30&&reviewBadges.positive.includes(decision.tag)&&reviewOpenings.has(fen(p).split(' ').slice(0,4).join(' '))?'book':decision.tag;
 if(!TAG_LABEL[current.tag])current.tag=null;
 const best=parseUci(before.moves[0]);
 current.comparison=best&&parent.pos.isLegal(best)?'Played '+current.san+'  ·  Best '+makeSan(parent.pos,best)+'  '+scoreText(before):'';
 current.explanation=decision.explanation||'';
}
function clearBatch(){
 batchToken=0;
 $('reviewLine').textContent='Review line';
}
$('reviewLine').onclick=async()=>{
 if(batchToken){think();return}
 const token=++epoch;batchToken=token;stop();
 const route=path(node);
 while(nextNode(route.at(-1)))route.push(nextNode(route.at(-1)));
 try{
   let prior=await evaluate(route[0].pos);
   for(const [index,current] of route.slice(1).entries()){
     if(epoch!==token||!prior?.length)return;
     $('reviewLine').textContent='Stop review · '+(index+1)+' / '+(route.length-1);
     const p=current.pos;
     const rows=p.isEnd()?[]:await evaluate(p);
     if(epoch!==token||!rows)return;
     current.parent.score=prior[0];current.score=rows[0];
     const move=new ReviewChess(fen(current.parent.pos)).move(current.code);
     const verified=await review.verifyOffers(move,{...prior[0],lines:prior},async f=>{
       if(epoch!==token)return;
       const replies=await evaluate(position(f));
       return replies?.[0];
     });
     if(epoch!==token)return;
     current.verified={prior,lines:verified.lines};
     classify(current,verified.lines,rows);
     prior=rows;showHistory();if(current===node)draw();
   }
   render();
 }catch(e){if(epoch===token)$('error').textContent=e.message}
 finally{if(epoch===token)think()}
};
async function think(){
 clearBatch();cg.setAutoShapes([]);$('danger').textContent='';
 const token=++epoch;stop();
 try{
   if(mode==='analysis')return await analyze(token);
   if(mode==='setup'||mode==='play'&&result){
     const target=node;
     if(prefs.evalBar)await quickScore(target);
     if(token===epoch&&node===target)meter(target.score);
     return;
   }
   if(mode!=='play'||result)return;
   if(node.pos.turn===mine)return;
   const start=performance.now();
   const answer=await search(fen(node.pos),variant,{ms:70+level*level*6,skill:Math.round((level-1)*20/9),multi:level<=4?4:1});
   await new Promise(r=>setTimeout(r,Math.max(0,(queue.length?260:1150)-(performance.now()-start))));
   if(token!==epoch||!answer)return;
   while($('promote').open&&epoch===token)await new Promise(r=>setTimeout(r,50));
   if(token!==epoch)return;
   const code=level<=3&&Math.random()<(4-level)*.23?answer.lines.at(-1)?.moves[0]||answer.best:answer.best;
   const m=parseUci(code);
   if(!m||!node.pos.isLegal(m))throw Error('No legal engine reply. Try taking back a move.');
   play(m);
 }catch(e){if(token===epoch)$('error').textContent=e.message}
}


function remember(){
 node.game={mine,bot:bots[opponent][0],result:result?(result.startsWith('white')?'1-0':result.startsWith('black')?'0-1':'1/2-1/2'):'*'};
 node.ending=result?{score:node.game.result,reason:result}:undefined;
 resume={start:fen(path(node)[0].pos),moves:path(node).slice(1).map(n=>n.code),variant,mine,opponent,level,result,clock};
 localStorage.setItem('recentGame',JSON.stringify(resume));
}
function enter(next,position,kind){
 if(path(node)[0]!==path(position)[0])lastScore=undefined;
 clearBatch();epoch++;stop();queue=[];mode=next;node=position;variant=kind;result='';$('error').textContent='';
 if(next!=='analysis')study.clear();
 history.replaceState(null,'',location.pathname+(next==='analysis'?'#analysis':'#play'));
 cg.setShapes([]);render();think();
}
function setup(){
 orientation=side==='black'?'black':'white';
 gameStart=null;mark('variant','standard');$('seedRow').hidden=true;
 enter('setup',root(),'standard');
}
$('resume').onclick=()=>{
 let p=root(load(resume.start,false).node.pos);
 for(const code of resume.moves)p=advance(p,parseUci(code),resume.variant);
 mine=orientation=resume.mine;level=resume.level;opponent=resume.opponent;
 pickBot(opponent);$('skill').value=level;$('skill').oninput();
 clock=resume.clock||null;
 enter('play',p,resume.variant);if(!resume.result)tick();
 if(resume.result){result=resume.result;remember();epoch++;stop();render()}
 remember();
};
$('start').onclick=()=>{
 if(gameStart)node=root(gameStart.clone());
 if(!gameStart&&variant==='960'&&(!$('seed').value||!$('seed').checkValidity())){$('error').textContent='Choose a number from 0 to 959.';return}
 mine=orientation=side==='random'?(Math.random()<.5?'white':'black'):side;
 level=+$('skill').value;
 const [minutes,inc]= $('clock').value.split('+').map(Number);
 clock=minutes?{white:minutes*60000,black:minutes*60000,inc:inc*1000,at:Date.now()}:null;
 enter('play',root(node.pos.clone()),variant);
 result=outcome(node)||'';remember();render();
};
$('analyze').onclick=()=>enter('analysis',node,variant);
$('analysisTab').onclick=e=>{e.preventDefault();if(mode!=='analysis')enter('analysis',node,variant)};
$('playTab').onclick=e=>{e.preventDefault();if(mode!=='play')setup()};
$('new').onclick=setup;
$('from').onclick=()=>{
 if(node.pos.isEnd())return;
 gameStart=node.pos.clone();side=orientation=gameStart.turn;
 mark('side',side);mark('variant',variant);$('seedRow').hidden=true;
 enter('setup',root(gameStart),variant);
};
$('reset').onclick=()=>{study.clear();orientation='white';enter('analysis',root(),'standard')};
$('resign').onclick=()=>{
 if(!confirm('Resign this game?'))return;
 result=opposite(mine)+' wins by resignation';queue=[];epoch++;stop();remember();render();
};
$('undo').onclick=()=>{
 if(!node.parent||clock)return;
 node=node.parent;
 if(node.pos.turn!==mine&&node.parent)node=node.parent;
 node.children=[];node.preferred=null;queue=[];remember();render();think();
};
$('first').onclick=()=>jump(path(node)[0]);$('back').onclick=()=>jump(node.parent);
$('next').onclick=()=>jump(nextNode(node));
$('last').onclick=()=>{let n=node;while(nextNode(n))n=nextNode(n);jump(n)};
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||e.target.matches('input,textarea,select'))return;
 if(e.key==='Escape'&&mode==='play')cancel();
 if(mode==='analysis'&&e.key==='ArrowLeft')$('back').click();
 if(mode==='analysis'&&e.key==='ArrowRight')$('next').click();
});
function input(fenOnly){
 $('inputTitle').textContent=fenOnly?'Current position':'Load FEN or PGN';
 $('text').value=fenOnly?fen(node.pos):'';$('text').readOnly=fenOnly;
 $('custom').checked=variant==='960';$('is960').hidden=fenOnly;
 $('message').textContent=fenOnly?'Select the position text to copy it.':'PGN opens at the last move of the main line.';
 $('apply').hidden=fenOnly;$('input').showModal();
 if(fenOnly)$('text').select();
}
$('load').onclick=()=>input(false);$('fen').onclick=()=>input(true);$('close').onclick=()=>$('input').close();
$('apply').onclick=()=>{
 try{
   const data=load($('text').value,$('custom').checked);study.clear();
   $('input').close();enter('analysis',data.node,data.variant);
 }catch(e){$('message').textContent='Could not load position. Check the FEN or main line. '+e.message}
};
$('export').onclick=()=>{
 const nodes=path(node),initial=fen(nodes[0].pos),end=node.pos.outcome();
 const outcome=node.ending?.score||node.game?.result|| (end?(end.winner==='white'?'1-0':end.winner==='black'?'0-1':'1/2-1/2'):'*');
 const tags=['[Event "Chess Insights"]','[Result "'+outcome+'"]'];
 if(node.game){
   const profile=JSON.parse(localStorage.getItem('chess-insights:insightsUser-lichess')||'null')||
     JSON.parse(localStorage.getItem('chess-insights:insightsUser-chesscom')||'null')||'You';
   const player=profile.replace(/[^a-zA-Z0-9_-]/g,'')||'You';
   for(const c of ['white','black'])tags.push('['+cap(c)+' "'+(c===node.game.mine?player:node.game.bot)+'"]');
   tags.push('[Date "'+new Date().toISOString().slice(0,10).replaceAll('-','.')+'"]');
 }
 if(variant==='960')tags.push('[Variant "Chess960"]');
 if(initial!==fen(Chess.default())||variant==='960')tags.push('[SetUp "1"]','[FEN "'+initial+'"]');
 const text=tags.join('\n')+'\n\n'+nodes.slice(1).map((n,i)=>(!i||n.parent.pos.turn==='white'?n.number+' ':'')+n.san).join(' ')+' '+outcome;
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/x-chess-pgn'}));
 a.download='chess-insights.pgn';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
resume=JSON.parse(localStorage.getItem('recentGame')||'null');
pickBot(1);settings();
study=library({current:()=>({node,variant,orientation}),open:(n,v,o)=>{orientation=o;enter('analysis',n,v)}});
// Keep broadcast updates independent of the move tree used by the engine.
const quickCache=new Map();
async function quickScore(target){
 if(target.score)return target.score;
 const end=target.pos.outcome();
 if(end)return target.score=end.winner?{mate:end.winner==='white'?1:-1}:{cp:0};
 const key=fen(target.pos);
 if(!quickCache.has(key)){
   const answer=await search(key,variant,{ms:180,multi:1});
   if(!answer?.lines[0])return;
   if(quickCache.size>250)quickCache.clear();
   quickCache.set(key,answer.lines[0]);
 }
 return target.score=quickCache.get(key);
}
const broadcast={
 effect,

 cue,
 async score(target){
   if(mode!=='extra')return;
   const score=await quickScore(target);
   if(score&&mode==='extra'&&broadcastGame&&node===target)meter(score);
   return score;
 },
 puzzle(n){
   puzzleReview=!!n;document.body.classList.toggle('puzzleReview',puzzleReview);
   if(n){
     mode='analysis';node=n;
     render();think();
   }else{
     epoch++;stop();clearBatch();cg.setAutoShapes([]);cg.setShapes([]);
     $('workspace').hidden=true;$('variant').textContent='Puzzles';
     document.title='Chess Insights · Puzzles';mode='extra';
   }
 },
 get analyzing(){return !!broadcastGame&&mode==='analysis'},

 attach(game){
   const changed=broadcastGame?.id!==game.id;
   broadcastGame=game;
   if(changed){lastScore=undefined;orientation='white';window.scrollTo(0,0);cg.redrawAll()}
   if(mode==='analysis')return;
   if(node!==game.node&&$('promote').open&&fen(node.pos)!==fen(game.node.pos))$('promote').close();
   node=game.node;activity.ready=true;
   $('variant').textContent=game.status;
   $('returnLive').hidden=game.following;
   $('returnLive').onclick=game.follow;
   if(prefs.evalBar&&!node.score)this.score(node).catch(e=>$('error').textContent=e.message);
   render();
 },
 analyze(move){
   if(!broadcastGame||mode!=='extra')return;
   // Replay into a fresh tree so a variation never alters the broadcast.
   const line=path(node);
   node=root(line[0].pos.clone());
   node.score=line[0].score;
   for(const n of line.slice(1)){
     node=advance(node,parseUci(n.code),'standard');
     node.score=n.score;node.ending=n.ending;
   }
   mode='analysis';$('returnLive').hidden=false;document.querySelector('main aside').scrollTop=0;
   if(move)play(move);else {render();think()}
 },
 reset(keepBoard=false){
   if(!broadcastGame)return;
   epoch++;stop();clearBatch();cg.setAutoShapes([]);cg.setShapes([]);cg.cancelMove();
   if($('promote').open)$('promote').close();
   $('workspace').hidden=$('meter').hidden=$('returnLive').hidden=true;
   $('error').textContent='';$('danger').textContent='';
   mode='extra';activity.ready=false;if(!keepBoard)broadcastGame=null;
   document.querySelector('main aside').scrollTop=0;
   document.body.classList.remove('exploring');
   document.title='Chess Insights · Watch';
 }
};
const section=new URLSearchParams(location.search).get('mode');
if(['puzzles','watch'].includes(section)){
 if(section==='watch')document.body.classList.add('watchPage');
 mode='extra';$('setup').hidden=true;$('extra').hidden=false;
 for(const id of ['playTab','analysisTab']){
   $(id).classList.remove('active');$(id).onclick=null;$(id).href='./'+(id==='playTab'?'':'#analysis');
 }
 document.querySelector('a[href="?mode='+section+'"]').classList.add('active');
 $('variant').textContent=cap(section);
 activity=activities(section,(n,o)=>{node=n;if(o)orientation=o;render()},cue,broadcast);
 activity.start();
}else if(section==='studies'){
 enter('analysis',root(),'standard');$('studies').click();
}else if(location.hash==='#analysis'){
 const saved=sessionStorage.getItem('reviewGame');
 sessionStorage.removeItem('reviewGame');
 try{
   const data=saved?JSON.parse(saved):null;
   let n=data?load(data.start,false).node:root();
   if(data){
     orientation=data.mine;
     for(const [code,tag] of data.moves){n=advance(n,parseUci(code),'standard');n.tag=tag}
     const winner=data.result==='Win'?data.mine:data.result==='Loss'?opposite(data.mine):null;
     if(winner||data.result==='Draw')n.ending={score:winner?(winner==='white'?'1-0':'0-1'):'1/2-1/2'};
     n=path(n)[data.ply];
   }
   enter('analysis',n,'standard');
 }catch{enter('analysis',root(),'standard');$('error').textContent='This game could not be opened.'}
}else setup();


function paintClock(){
 for(const [id,c] of [['top',opposite(orientation)],['bottom',orientation]]){
  const el=$(id);let t=el.querySelector('time');
  if(!t){t=document.createElement('time');el.append(t)}
  const running=!result&&node.pos.turn===c;
  const ms=Math.max(0,clock[c]-(running?Math.max(0,Date.now()-clock.at):0));
  const secs=Math.ceil(ms/1000);
  t.textContent=ms<10000?(ms/1000).toFixed(1):Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
  t.classList.toggle('active',running);
 }
}
function tick(){
 if(mode!=='play'||!clock||result)return;
 const c=node.pos.turn,now=Date.now();
 clock[c]-=Math.max(0,now-clock.at);clock.at=now;
 if(clock[c]>0){paintClock();return false}
 clock[c]=0;
 result=node.pos.hasInsufficientMaterial(opposite(c))?'Draw · timeout against insufficient material':opposite(c)+' wins on time';
 queue=[];epoch++;stop();$('promote').close();remember();render();return true;
}
setInterval(tick,100);

