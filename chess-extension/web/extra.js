import {watch} from './watch.js';
import {root,position,advance,fen,path,load} from './game.js';
import {parseUci} from 'chessops/util';

import {makeSan} from 'chessops/san';
const $=id=>document.getElementById(id);
function el(tag,text,click){
 const e=document.createElement(tag);e.textContent=text;if(click)e.onclick=click;return e;
}
const button=(s,f)=>el('button',s,f);
export function library({current,open}){
 const read=()=>JSON.parse(localStorage.getItem('studyBook')||'[]');
 const write=items=>localStorage.setItem('studyBook',JSON.stringify(items));
 const notes=$('notes'),area=notes.querySelector('textarea');
 let active;
 function render(n,analysis){
   notes.hidden=!analysis||!active;
   if(!notes.hidden){
     notes.firstElementChild.textContent=active.name+' / '+active.chapter;
     area.value=n.note||'';
   }
 }
 area.oninput=()=>current().node.note=area.value;
 function save(id,name,chapter){
   const {node,variant,orientation}=current(),first=path(node)[0];
   const encode=n=>({move:n.code,ending:n.ending,note:n.note,here:n===node,preferred:n.preferred?.code,children:n.children.map(encode)});
   const item={id,name,chapter,variant,orientation,start:fen(first.pos),tree:encode(first)};
   try{write([item,...read().filter(x=>x.id!==id)])}catch{alert('Storage full. Chapter could not be saved.');return}
   active=item;render(node,true);$('library').close();
 }
 notes.lastElementChild.onclick=()=>{
   save(active.id,active.name,active.chapter);
   notes.lastElementChild.textContent='Saved';
   setTimeout(()=>notes.lastElementChild.textContent='Save chapter',1100);
 };
 function restore(item){
   let selected;
   function walk(n,data){
     if(data.here)selected=n;n.note=data.note;n.ending=data.ending;
     for(const c of data.children){
       const child=advance(n,parseUci(c.move),item.variant);
       if(c.move===data.preferred)n.preferred=child;
       walk(child,c);
     }
   }
   walk(root(position(item.start)),item.tree);
   active=item;$('library').close();open(selected,item.variant,item.orientation);
 }
 $('saveStudy').onclick=()=>save(Date.now(),$('studyName').value.trim()||'My study',$('chapter').value.trim()||'Chapter '+(read().length+1));
 $('dismiss').onclick=()=>$('library').close();
 function list(){
   const shelf=$('shelf');shelf.replaceChildren();
   const items=read().sort((a,b)=>a.name.localeCompare(b.name)||a.id-b.id);
   if(!items.length)shelf.append(el('small','No chapters yet. Save this position or close and build a line first.'));
   let last;
   for(const item of items){
     if(last!==item.name)shelf.append(el('strong',last=item.name));
     const row=el('div','');row.className='spread';
     row.append(button(item.chapter,()=>restore(item)),button('Delete',()=>{
       if(confirm('Delete this chapter?')){
         write(read().filter(i=>i.id!==item.id));
         if(active?.id===item.id){active=null;notes.hidden=true}
         list();
       }
     }));shelf.append(row);
   }
 }
 $('studies').onclick=()=>{list();$('studyName').value=active?.name||'';$('chapter').value='';$('library').showModal()};
 return {render,clear(){active=null;notes.hidden=true}};
}

async function request(route){
 const response=await fetch('https://lichess.org/api/'+route,{cache:route.startsWith('broadcast/')?'no-store':'default',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Feed returned '+response.status);
 return route.endsWith('.pgn')?response.text():response.json();
}
export function activities(section,show,cue,broadcast){
 const state={names:{white:'White',black:'Black'},ready:false};
 const panel=$('extra');
 document.title='Chess Insights · '+(section==='watch'?'Watch':'Puzzles');
 if(section==='watch')state.start=()=>watch(request,state,broadcast);
 else puzzles(panel,state,show,cue,broadcast);
 return state;
}
function puzzles(panel,state,show,cue,review){
 let puzzleId,reviewing=false,finished=false;
 const badge=el('div','');badge.id='puzzleResult';badge.hidden=true;badge.setAttribute('role','status');
 $('stage').insertBefore(badge,$('stage').querySelector('.tools'));
 function feedback(correct,text){
   review.effect(correct?'success':'wrong');
   const mark=correct?'✓':'✕';
   badge.className=correct?'correct':'wrong';badge.hidden=false;badge.textContent=mark+' '+text;
   const stamp=el('span',mark);stamp.className=badge.className;stamp.title=text;
   $('attempts').append(stamp);
   $('attempts').scrollLeft=$('attempts').scrollWidth;
 }
 function clear(){
   if(reviewing){review.puzzle(null);reviewing=false}
   badge.hidden=true;
 }
 let version=0,deck=[],kind,score,misses,end,interval,n,steps,index,seen;
 function menu(){
   clear();version++;clearInterval(interval);state.ready=false;
   state.names={white:'White',black:'Black'};show(root(),'white');
   panel.innerHTML='<p class="eyebrow">TRAINING</p><h1>Play puzzles</h1>';
   for(const [key,title] of [['daily','Daily puzzle'],['rush3','Puzzle Rush · 3 min'],['rush5','Puzzle Rush · 5 min'],['streak','Puzzle Streak'],['practice','Practice · unlimited']]){
     const record=localStorage.getItem('record-'+key);
     panel.append(button(title+(record?'  ·  Best '+record:''),()=>start(key)));
   }
   panel.append(el('small','Rush ends after three misses or when time runs out. Streak ends on the first miss. Puzzles by Lichess.'));
 }
 state.start=menu;
 function start(key){
   clear();finished=false;kind=key;score=misses=end=0;deck=[];seen=new Set();
   panel.innerHTML='<p class="eyebrow">TRAINING</p><h2></h2><div id="runScore"></div><div id="attempts" aria-label="Attempt history"></div><strong id="status"></strong><div class="choices" id="actions"></div><small id="credit"></small>';
   panel.querySelector('h2').textContent=key==='daily'?'Daily puzzle':key==='streak'?'Puzzle Streak':key==='practice'?'Practice':'Puzzle Rush';
   panel.append(button('All modes',menu));next();
 }
 function finish(reason){
   if(finished)return;
   finished=true;
   const expired=Date.now()>=end;
   if(expired)review.effect('timeout');
   $('runScore').classList.add('rushComplete');
   badge.hidden=false;badge.className='rushComplete';
   badge.textContent='Rush complete · '+score+' solved';
   ++version;clearInterval(interval);state.ready=false;if(n)show(n);$('actions').hidden=false;$('promote').close();
   $('status').textContent=expired?'Time is up.':reason;$('actions').replaceChildren(button('Play again',()=>start(kind)));
 }
 function update(){
   if(finished)return false;
   const secs=Math.max(0,Math.ceil((end-Date.now())/1000));
   $('runScore').textContent=score+' solved'+(end?' · '+misses+'/3 misses · '+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'):'');
   if(end&&!secs){finish('Time is up.');return false}return true;
 }
 async function next(){
   const id=++version;
   state.ready=false;$('actions').replaceChildren();$('status').textContent='Loading puzzle…';$('credit').textContent='';
   try{
     if(!deck.length){
       const data=await request(kind==='daily'?'puzzle/daily':'puzzle/batch/mix?nb=30');
       if(version!==id)return;
       deck=(data.puzzles||[data]).map(d=>({...d.puzzle,pgn:d.game?.pgn})).filter(p=>(p.fen||p.pgn)&&p.solution?.length&&!seen.has(p.id)).sort((a,b)=>a.rating-b.rating);
     }
     const p=deck.shift();seen.add(p.id);puzzleId=p.id;badge.hidden=true;
     n=p.fen?root(position(p.fen)):load(p.pgn,false).node;steps=p.solution;
     if(!n.pos.isLegal(parseUci(steps[0])))throw Error('Invalid puzzle position');index=0;
     if(p.lastMove)n.last=[p.lastMove.slice(0,2),p.lastMove.slice(2)];
     state.names={[n.pos.turn]:'You · '+n.pos.turn,[n.pos.turn==='white'?'black':'white']:'Opponent'};
     state.ready=true;show(n,n.pos.turn);
     $('status').textContent=(n.pos.turn==='white'?'White':'Black')+' to move';
     $('credit').textContent='Lichess #'+p.id+' · '+p.rating+(kind==='daily'&&localStorage.getItem('solvedDaily')===p.id?' · ✓ Completed':'');
     if(!end&&kind.startsWith('rush')){end=Date.now()+Number(kind.at(-1))*60000;interval=setInterval(update,200)}
     update();
     if(kind==='practice'||kind==='daily')$('actions').append(button('Show solution',()=>{
       state.ready=false;const line=[];
       for(const code of steps.slice(index)){n=advance(n,parseUci(code),'standard');line.push(n.san)}
       show(n);$('status').textContent=line.join(' ');$('actions').replaceChildren(button(kind==='daily'?'Retry':'Next puzzle',kind==='daily'?()=>start(kind):next));
     }));
   }catch{
     if(id!==version)return;
     state.ready=false;clearInterval(interval);$('status').textContent='Puzzle feed unavailable. Check your connection and try again later.';
     $('actions').replaceChildren(button('Restart',()=>start(kind)));
   }
 }
 state.move=m=>{
   if(!state.ready||!update())return show(n);
   const played=advance(n,m,'standard');
   if(played.code!==steps[index]&&!played.pos.isCheckmate()){
     misses++;feedback(false,kind==='streak'?'Wrong move · Streak ended':'Wrong move');
     if(kind==='daily'||kind==='streak'){
       version++;state.ready=false;reviewing=true;
       $('status').textContent=played.san+' was incorrect. Explore the position or step back to try another line.';
       $('actions').replaceChildren(button('Before mistake',()=>review.puzzle(n)),button(kind==='daily'?'Retry puzzle':'New streak',()=>start(kind)));
       review.puzzle(played);return;
     }
     show(n);
     if(misses===3&&end){update();finish('Three misses. The move was '+makeSan(n.pos,parseUci(steps[index])));return}
     $('status').textContent=end?'Miss · next puzzle':'Try another move.';
     if(end){state.ready=false;update();const id=version;setTimeout(()=>{if(id===version)next()},850)}
     return;
   }
   n=played;index++;state.ready=false;show(n);
   const id=version;
   if(index>=steps.length||n.pos.isCheckmate()){
     score++;if(!update())return;feedback(true,'Puzzle completed');if(kind==='daily')localStorage.setItem('solvedDaily',puzzleId);$('status').textContent='Solved!';$('actions').replaceChildren();
     if(end||kind==='streak'){
       const k='record-'+kind;localStorage.setItem(k,Math.max(score,Number(localStorage.getItem(k))));
       setTimeout(()=>{if(id===version)next()},850);
     }else $('actions').append(button('Next puzzle',kind==='daily'?()=>start('practice'):next));
   }else{
     cue(n.san);$('actions').hidden=true;
     setTimeout(()=>{
       if(id!==version)return;
       n=advance(n,parseUci(steps[index++]),'standard');cue(n.san);state.ready=true;show(n);
       $('actions').hidden=false;$('status').textContent='Keep going';
     },340);
   }
 };
}

