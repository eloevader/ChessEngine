import {parsePgn,startingPosition,parseComment} from 'chessops/pgn';
import {parseSan} from 'chessops/san';
import {makeSquare,roleToChar} from 'chessops/util';
import {root,advance,fen,path} from './game.js';

const $=id=>document.getElementById(id);
function el(tag,cls='',text=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
}
function button(label,fn,cls=''){
 const b=el('button',cls,label);b.onclick=fn;return b;
}
function link(label,url){
 const a=el('a','',label);
 if(/^https:\/\//.test(url)){a.href=url;a.rel='noopener';a.target='_blank'}
 return a;
}
function photo(url,credit){
 const i=el('img');i.alt='';i.loading='lazy';i.referrerPolicy='strict-origin-when-cross-origin';
 if(credit)i.title='Photo © '+credit;
 i.onerror=()=>i.remove();i.src=url;return i;
}
const date=t=>t?new Date(t).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Time TBA';
function player(g,c){
 const h=g.headers,k=c==='white'?'White':'Black';
 return {name:h.get(k)||k,title:h.get(k+'Title'),rating:Number(h.get(k+'Elo'))||0,id:h.get(k+'FideId')};
}
function parse(text){
 return parsePgn(text).map((g,i)=>{
   const white=player(g,'white'),black=player(g,'black');
   return {white,black,board:i+1,g,result:g.headers.get('Result')||'*',id:g.headers.get('GameURL')||String(i+1)};
 });
}
function decode(game){
 if(game.nodes)return game.nodes;
 let n=root(startingPosition(game.g.headers).unwrap());n.time={};
 for(const item of game.g.moves.mainline()){
   const m=parseSan(n.pos,item.san);if(!m)break;
   const side=n.pos.turn;
   n=advance(n,m,'standard');n.time={...n.parent.time};
   for(const note of item.comments||[]){
     const seconds=parseComment(note).clock;
     if(seconds!=null)n.time[side]=seconds;
   }
 }
 return game.nodes=path(n);
}
const themes=['wood','green','blue','brown','plum','slate'];
function board(n,theme,flip){
 const view=el('div','tvBoard '+theme);
 for(const last of n.last||[])square(last,el('i'));
 for(const [sq,p] of n.pos.board){
   const img=el('img');img.alt='';img.src='insights-art/'+p.color[0]+roleToChar(p.role).toUpperCase()+'.svg';
   square(makeSquare(sq),img);
 }
 function square(name,piece){
   const f=name.charCodeAt(0)-97,r=Number(name[1])-1;
   piece.style.left=(flip?7-f:f)*12.5+'%';piece.style.top=(flip?r:7-r)*12.5+'%';view.append(piece);
 }
 return view;
}
function clockText(s){
 s=Math.max(0,Math.ceil(s));return (s>=3600?Math.floor(s/3600)+':':'')+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
}
function tick(){
 for(const t of document.querySelectorAll('#tv time[data-end]'))t.textContent='≈ '+clockText((Number(t.dataset.end)-Date.now())/1000);
}

export function watch(request){
 document.querySelector('main').hidden=true;
 const tv=el('article');tv.id='tv';document.body.append(tv);
 let photos=localStorage.getItem('watchPhotos')!=='off';
 if(location.hostname.endsWith('.github.io')&&!localStorage.getItem('watchPhotos'))photos=false;
 let entries=[],chosen,detail,round,games=[],current,ply=null,flipped=false;
 let tab='Games',generation=0,query='',limit=6,seed=0,refreshed=0,busy=false;
 let theme=localStorage.getItem('watchTheme')||JSON.parse(localStorage.getItem('boardSettings')||'{}').theme||'wood';
 const cache=new Map(),lastSeen=new Map();
 const fetchRound=id=>request('broadcast/round/'+encodeURIComponent(id)+'.pgn').then(parse);
 function person(p){
   const row=el('span','person'),avatar=el('span','portrait',p.name.charAt(0));
   const pic=detail.photos?.[p.id];if(photos&&pic?.small)avatar.append(photo(pic.small,pic.credit));
   row.append(avatar);
   if(p.title)row.append(el('b','',p.title));
   row.append(el('strong','',p.name));
   if(p.rating)row.append(el('small','',p.rating));
   return row;
 }
 function banner(t){
   const cover=el('div','cover');
   const hash=Array.from(t.name).reduce((v,c)=>v+c.charCodeAt(0),0);
   cover.style.setProperty('--hue',String([160,204,20,255,330,185][hash%6]));
   const art=el('div','poster');
   for(const piece of ['b'+('BRN'[hash%3]),'w'+('NQKR'[hash%4])]){
     const image=el('img');image.alt='';image.src='insights-art/'+piece+'.svg';art.append(image);
   }
   cover.append(art);
   if(photos&&t.image)cover.append(photo(t.image));return cover;
 }
 function home(){
   generation++;chosen=null;busy=false;tv.replaceChildren();
   const heading=el('div','tvRow');heading.append(el('h1','','Watch chess'),button('Refresh',directory),link('Chess.com Events ↗','https://www.chess.com/events'));
   const label=el('label'),toggle=el('input');toggle.type='checkbox';toggle.checked=photos;
   toggle.onchange=()=>{photos=toggle.checked;localStorage.setItem('watchPhotos',photos?'on':'off');paint(search.value.toLowerCase())};
   label.append(toggle,' Event and player photos from Lichess');heading.append(label);
   const search=el('input');search.type='search';search.placeholder='Search events or locations';search.oninput=()=>paint(search.value.toLowerCase());
   const groups=el('div');tv.append(heading,search,groups);
   function paint(term){
     groups.replaceChildren();
     for(const type of ['Ongoing','Upcoming','Completed']){
       const items=entries.filter(e=>e.section===type&&(e.tour.name+' '+(e.tour.info?.location||'')).toLowerCase().includes(term));
       const grid=el('div','events');groups.append(el('h2','',type+' · '+items.length),grid);
       if(!items.length)grid.append(el('small','','No matching events in the feed.'));
       let index=0;
       function more(){
         for(const entry of items.slice(index,index+6)){
           const t=entry.tour,r=entry.round;
           const card=button('',()=>open(entry),'event');
           card.append(banner(t),el('small','',r.ongoing?'● LIVE   ·   '+r.name:entry.section==='Ongoing'&&!r.finished?r.name+' · '+date(r.startsAt):date(r.startsAt||t.dates?.[0])),el('strong','',t.name),el('small','',[t.info?.location,t.info?.tc].filter(Boolean).join('  ·  ')));
           grid.append(card);
         }
         index+=6;
         if(index<items.length){const b=button('Show more',()=>{b.remove();more()});grid.after(b)}
       }
       more();
     }
   }
   paint('');
 }
 async function directory(){
   const token=++generation;
   tv.replaceChildren(el('h2','','Loading tournaments…'));
   try{
     const data=await request('broadcast/top');if(token!==generation)return;
     entries=['active','upcoming','past'].flatMap(group=>(data[group]?.currentPageResults||data[group]||[]).filter(e=>e.round&&e.tour).map(e=>({
       ...e,// A grouped championship can be active while its next stage is scheduled.
       section:e.round.ongoing||group==='active'?'Ongoing':group==='past'?'Completed':'Upcoming'
     })));
     entries.sort((a,b)=>a.section==='Upcoming'?a.round.startsAt-b.round.startsAt:a.section==='Completed'?(b.round.finishedAt||b.round.startsAt)-(a.round.finishedAt||a.round.startsAt):
       (b.tour.tier||0)-(a.tour.tier||0)||Number(!!b.round.ongoing)-Number(!!a.round.ongoing)||b.round.startsAt-a.round.startsAt);
     home();
   }catch{if(token===generation)tv.replaceChildren(el('p','','Broadcasts unavailable.'),button('Retry',directory))}
 }
 async function open(entry){
   const token=++generation;chosen=entry;busy=false;cache.clear();lastSeen.clear();query='';tab='Games';current=null;games=[];refreshed=0;
   tv.replaceChildren(button('‹ Events',home),el('h2','',entry.tour.name));
   window.scrollTo(0,0);
   let data;
   try{data=await request('broadcast/'+encodeURIComponent(entry.tour.id))}catch{}
   if(token!==generation)return;
   if(!data&&!entry.round.id){tv.append(el('p','','Stage unavailable. Please retry.'),button('Retry',()=>open(entry)));return}
   detail=data||{tour:entry.tour,rounds:[entry.round]};
   const rounds=detail.rounds;
   if(data?.tour)entry={...entry,tour:data.tour};
   round=rounds.find(r=>r.ongoing)||rounds.find(r=>r.id===entry.round.id)||rounds.filter(r=>r.finished).at(-1)||rounds.find(r=>r.id===detail.defaultRoundId)||rounds.at(-1)||entry.round;
   if(!round?.id){tv.append(el('p','','Rounds have not yet been announced.'));return}
   const head=el('div','hero'),info=el('div');
   info.append(el('h1','',entry.tour.name),el('small','',[entry.tour.info?.format,entry.tour.info?.tc,entry.tour.info?.location].filter(Boolean).join(' · ')));
   head.append(banner(entry.tour),info);
   const bar=el('div','tvRow'),tabs=el('div','tvRow tabs'),body=el('section'),sync=el('small');
   sync.id='sync';body.id='tvBody';tabs.id='tabs';
   const select=el('select');select.id='round';select.ariaLabel='Round';
   for(const r of rounds)select.add(new Option(r.name+(r.ongoing?' · Live':''),r.id));
   select.value=round.id;select.onchange=()=>changeRound(rounds.find(r=>r.id===select.value));
   bar.append(button('‹ Events',home));
   const stages=detail.group?.tours;
   if(stages?.length>1){
     const picker=el('select');picker.id='stagePicker';picker.ariaLabel='Championship stage';
     for(const stage of stages)picker.add(new Option((stage.live?'Live · ':'')+stage.name,stage.id));
     picker.value=entry.tour.id;
     picker.onchange=()=>{
       const next=stages.find(t=>t.id===picker.value);
       open({tour:{id:next.id,name:detail.group.name+' · '+next.name},round:{},section:entry.section});
     };
     bar.append(picker);
   }
   bar.append(select,button('Refresh',()=>refresh(true)),sync);
   if(entry.tour.url)bar.append(link('Broadcast ↗',entry.tour.url));
   for(const name of ['Games','Bird’s view','Standings','Results','Schedule'])tabs.append(button(name,()=>{current=null;query='';tab=name;render()}));
   tv.replaceChildren(head,bar,tabs,body);
   if(!data)info.append(el('p','','Limited schedule · event details unavailable'));
   render();refresh();
 }
 function changeRound(r){
   if(!r)return;
   generation++;busy=false;round=r;$('round').value=r.id;current=null;tab='Games';query='';games=cache.get(r.id)||[];refreshed=0;render();refresh();
 }
 async function refresh(force=false){
   if(!chosen||busy)return;
   const token=generation;
   busy=true;$('sync').textContent='Updating…';
   try{
     const fresh=round.finished&&cache.has(round.id)&&!force?cache.get(round.id):await fetchRound(round.id);
     if(token!==generation)return;
     games=fresh;cache.set(round.id,games);refreshed=Date.now();
     $('sync').textContent='Updated '+new Date().toLocaleTimeString();
     if(tab!=='Schedule'&&tab!=='Standings'){
       const focused=document.activeElement===$('tvBody').querySelector('input');
       const caret=focused?document.activeElement.selectionStart:0;
       render();
       if(focused){
         const input=$('tvBody').querySelector('input');
         input?.focus({preventScroll:true});input?.setSelectionRange(caret,caret);
       }
     }
     else if(tab==='Standings')standings();
   }catch{if(token===generation)$('sync').textContent='Update failed · retry later'}
   finally{if(token===generation)busy=false}
 }
 function render(){
   for(const b of $('tabs').children)b.setAttribute('aria-pressed',b.textContent===tab);
   const body=$('tvBody');body.replaceChildren();
   if(tab==='Schedule'){
     for(const r of detail.rounds){
       const row=button('',()=>changeRound(r),'match');
       row.append(el('strong','',r.name),el('small','',date(r.startsAt)),el('span','',r.ongoing?'Live':r.finished?'Finished':'Scheduled'));body.append(row);
     }
     return;
   }
   if(tab==='Standings')return standings();
   const controls=el('div','tvRow'),list=el('div');list.id='list';
   body.append(controls,list);
   if(current){
     const game=games.find(g=>g.id===current);
     if(game)return single(game,controls,list);
     current=null;
   }
   const filter=el('input');filter.type='search';filter.placeholder='Find a player';filter.value=query;
   filter.oninput=()=>{query=filter.value;paint()};
   controls.append(filter);
   if(tab==='Bird’s view'){
     const count=el('select');count.ariaLabel='Boards';
     for(const i of [2,4,6,9,12])count.add(new Option(i+' boards',i));
     count.value=limit;count.onchange=()=>{limit=+count.value;paint()};controls.append(count);palette(controls);
   }
   function paint(){
     const items=games.filter(g=>(tab!=='Results'||g.result!=='*')&&(g.white.name+' '+g.black.name).toLowerCase().includes(query.toLowerCase()));
     list.replaceChildren();list.className='';
     if(!items.length){list.append(el('p','',!refreshed?'Loading boards…':query?'No matching players.':tab==='Results'?'No finished games in this round.':'Waiting for pairings.'));return}
     if(tab==='Bird’s view'){
       list.className='birds';
       items.sort((a,b)=>Number(b.result==='*')-Number(a.result==='*')||b.white.rating+b.black.rating-a.white.rating-a.black.rating);
       for(const g of items.slice(0,limit)){
         const b=button('',()=>select(g),'mini');
         b.append(frame(g,null,false));list.append(b);
       }
     }else for(const g of items){
       const row=button('',()=>select(g),'match');
       row.append(person(g.white),el('b','',g.result==='*'?(round.ongoing?'Live':'vs'):g.result),person(g.black));list.append(row);
     }
   }
   paint();
   if(tab==='Bird’s view')body.append(el('small','','Highest combined ratings first. ≈ clocks count down from the last reported move.'));
 }
 function select(g){current=g.id;ply=null;flipped=false;render()}
 function palette(controls){
   const select=el('select');select.ariaLabel='Board color';
   for(const t of [...themes,'random'])select.add(new Option(t[0].toUpperCase()+t.slice(1),t));
   select.value=theme;select.onchange=()=>{theme=select.value;localStorage.setItem('watchTheme',theme);render()};
   controls.append(select,button('Shuffle colors',()=>{seed+=1+Math.floor(Math.random()*5);theme='random';localStorage.setItem('watchTheme',theme);render()}));
 }
 function frame(g,index,flip){
   const box=el('div','frame');
   let nodes;
   try{nodes=decode(g)}catch{box.textContent='Position unavailable';return box}
   const n=nodes[Math.min(index??Infinity,nodes.length-1)];
   const color=theme==='random'?themes[(seed+g.board*5)%themes.length]:theme;
   const live=index===null&&g.result==='*'&&round.ongoing;
   if(live&&lastSeen.get(g.id)?.ply!==n.ply)lastSeen.set(g.id,{ply:n.ply,at:refreshed});
   function strip(side){
     const row=el('div','tvRow strip'),time=el('time');
     const value=n.time[side];time.textContent=value!=null?clockText(value):'—';
     if(live&&side===n.pos.turn&&value!=null){
       time.dataset.end=lastSeen.get(g.id).at+value*1000;time.className='running';time.textContent='≈ '+clockText((Number(time.dataset.end)-Date.now())/1000);
     }
     row.append(person(g[side]),time);return row;
   }
   box.append(strip(flip?'white':'black'),board(n,color,flip),strip(flip?'black':'white'));
   const played=el('small','',(n.san?n.number+' '+n.san:'Starting position')+' · '+(index!==null?'Replay':g.result==='*'?'Following':g.result));
   if(current)played.id='played';box.append(played);return box;
 }
 function single(g,controls,list){
   controls.append(button('‹ Back to boards',()=>{current=null;render()}));palette(controls);
   list.className='single';
   list.append(frame(g,ply,flipped));
   if(!g.nodes)return;
   const end=g.nodes.length-1;
   const tools=el('div','tvRow');
   function step(text,id,index){const b=button(text,()=>{ply=index;render()});b.id=id;tools.append(b)}
   step('‹ Back','prevMove',Math.max(0,(ply??end)-1));step('Next ›','step',Math.min(end,(ply??end)+1));step('Follow','follow',null);
   tools.append(button('Flip',()=>{flipped=!flipped;render()}),button('Analyze',()=>{
     sessionStorage.setItem('reviewGame',JSON.stringify({start:fen(g.nodes[0].pos),moves:g.nodes.slice(1).map(n=>[n.code]),ply:Math.min(ply??end,end),mine:flipped?'black':'white'}));
     location.assign('./#analysis');
   }));
   list.append(tools,el('small','','≈ Estimated from broadcast clocks. Updates may be delayed.'));
 }
 function standings(){
   const body=$('tvBody');body.replaceChildren();
   const points=new Map();
   for(const all of cache.values())for(const g of all){
     if(!['1-0','0-1','1/2-1/2'].includes(g.result))continue;
     for(const side of ['white','black']){
       const p=g[side],key=p.id||p.name;
       const row=points.get(key)||{p,score:0,count:0};row.count++;
       row.score+=g.result==='1/2-1/2'?.5:Number(g.result===(side==='white'?'1-0':'0-1'));points.set(key,row);
     }
   }
   const rounds=detail.rounds.filter(r=>r.finished||r.ongoing||r.id===round.id);
   const missing=rounds.filter(r=>!cache.has(r.id));
   const tools=el('div','tvRow');body.append(tools);
   tools.append(el('small','',cache.size+' rounds loaded · Broadcast points only. Byes, tie-breaks and unbroadcast games excluded.'));
   const official=detail.tour.info?.standings;if(official)tools.append(link('Official standings ↗',official));
   if(missing.length)tools.append(button(busy?'Loading rounds…':'Include all played rounds',async()=>{
     if(busy)return;
     busy=true;const token=generation;let failed=false;
     try{
       for(const r of missing){
         if(token!==generation||tab!=='Standings')break;
         $('sync').textContent='Loading '+r.name;
         const rows=await fetchRound(r.id);
         if(token!==generation)return;
         cache.set(r.id,rows);if(r.id===round.id){games=rows;refreshed=Date.now()}
         if(tab==='Standings')standings();
       }
     }catch{failed=true}
     finally{if(token===generation){busy=false;$('sync').textContent=failed?'Some rounds unavailable':'Updated';if(tab==='Standings')standings()}}
   }));
   for(const row of [...points.values()].sort((a,b)=>b.score-a.score||b.p.rating-a.p.rating)){
     const line=el('div','match');line.append(person(row.p),el('small','',row.count+' games'),el('strong','',row.score+' pts'));body.append(line);
   }
   if(!points.size)body.append(el('p','','No completed games loaded.'));
 }
 directory();
 setInterval(tick,500);
 setInterval(()=>{if(chosen&&$('sync')&&!document.hidden&&!round?.finished&&tab!=='Schedule'&&tab!=='Standings')refresh()},15000);
}

