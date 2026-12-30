(()=>{
  const q=s=>document.querySelector(s);
  const categories=['brilliant','tactic','blunder','miss','mistake'];
  const {TAG_COLOR,TAG_LABEL,glyphHtml}=reviewBadges;
  const {counts,personal,link}=insightData;
  const platforms={lichess:'Lichess',chesscom:'Chess.com',pgn:'PGN'};
  const line=(node,text)=>node.textContent=text;
  const message=text=>line(q('#status'),text);
  const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)line(n,text);return n;};
  const amount=(n,word)=>n.toLocaleString()+' '+word+(n===1?'':'s');
  const pageSize=12;
  for(const id of ['historyPeriod','filePeriod','filterPeriod']){
    const select=q('#'+id),initial=id==='historyPeriod'?'week':'all';
    for(const [key,name] of Object.entries(insightData.periods))
      select.add(new Option(key==='all' && id!=='filterPeriod'?'All time (slow)':name,key,key===initial,key===initial));
  }
  q('#filterPeriod').add(new Option('Custom dates','custom'));
  let games=[],accounts={},rows=[],selected='all',page=0,display=[],busy=false,practice=[],current=-1;
  let refreshing=false;
  function icon(tag){
    const n=el('i');
    n.style.setProperty('--grade',TAG_COLOR[tag]);
    n.innerHTML=glyphHtml(tag,'70%');
    n.setAttribute('aria-hidden','true');
    return n;
  }
  for(const speed of recordingInfo.speeds)q('[name=speed]').add(new Option(speed,speed));
  const cards=new Map();
  for(const tag of categories){
    const card=el('button');
    card.style.setProperty('--grade',TAG_COLOR[tag]);
    card.append(icon(tag),el('span',TAG_LABEL[tag]),el('strong'),el('small'));
    card.onclick=()=>{page=0;selected=selected===tag?'all':tag;render();};
    q('#cards').append(card);cards.set(tag,card);
  }
  function chart(all){
    const months=new Map();
    for(const group of insightData.groupGames(all)){
      const {g}=group[0];
      const key=g.day.slice(0,7);
      if(!months.has(key))months.set(key,{total:0,matches:0});
      const bucket=months.get(key);
      bucket.total++;
      if(group.some(({m})=>selected==='all'?categories.includes(m.tag):m.tag===selected))bucket.matches++;
    }
    const label=selected==='all'?'All five categories':TAG_LABEL[selected];
    line(q('#metric'),label+' per 100 games');
    const root=q('#chart');
    root.replaceChildren();
    const keys=[...months.keys()].sort();
    line(q('#range'),amount(keys.length,'active month'));
    if(!keys.length){line(root,'Your monthly trend will appear after a matching review.');return;}
    const max=Math.max(1,...keys.map(k=>100*months.get(k).matches/months.get(k).total));
    for(const k of keys){
      const {total,matches}=months.get(k), value=100*matches/total;
      const n=el('div'),bar=el('div');
      n.className='month';
      bar.style.height=Math.max(2,Math.round(82*value/max))+'px';
      bar.style.setProperty('--grade',value?TAG_COLOR[selected]||'var(--mint)':'#485265');
      n.append(el('b',value.toFixed(1)),bar,el('span',new Date(k+'-01T12:00').toLocaleDateString(undefined,{month:'short',year:'2-digit'})));
      n.title=k+' · '+matches+' of '+amount(total,'game');
      root.append(n);
    }
    root.scrollLeft=root.scrollWidth;
  }
  function render(){
    const period=q('#filterPeriod').value;
    const start=period==='custom'?0:insightData.since(period);
    const now=Date.now();
    const all=personal(start?games.filter(g=>(g.date||g.savedAt)>=start && (g.date||g.savedAt)<=now):games,accounts,Object.fromEntries(new FormData(q('#filters'))));
    rows=all.filter(({m})=>categories.includes(m.tag));
    const stats=counts(rows);
    line(q('#intro'),amount(stats.get('all')?.games.size||0,'game')+' · '+amount(rows.length,'move')+' by you');
    for(const [tag,card] of cards){
      const s=stats.get(tag);
      line(card.querySelector('strong'),(s?.games.size||0).toLocaleString());
      line(card.querySelector('small'),amount(s?.moves||0,'move'));
      card.setAttribute('aria-pressed',String(selected===tag));
    }
    q('#all').setAttribute('aria-pressed',String(selected==='all'));
    chart(all);
    display=insightData.groupGames(selected==='all'?rows:rows.filter(r=>r.m.tag===selected));
    line(q('#heading'),selected==='all'?'Matching games':TAG_LABEL[selected]+' games');
    line(q('#count'),amount(display.length,'game')+' · '+amount(stats.get(selected)?.moves||0,'move'));
    practice=rows.filter(r=>r.m.tag==='miss');
    q('#practice').disabled=!practice.length;
    q('#practice').title=amount(practice.length,'puzzle')+' in these filters';
    page=Math.min(page,Math.max(0,Math.ceil(display.length/pageSize)-1));gallery();
  }
  function gallery(){
    const body=q('#gallery');
    body.replaceChildren();
    q('#empty').hidden=!!display.length;
    q('#pages').hidden=display.length<=pageSize;
    line(q('#empty'),!accounts.lichess&&!accounts.chesscom?'Save your player profiles above to see your own moves.':
      refreshing?'Updating classifications…':!games.length?'Complete a review or import a finished PGN.':'No matching games. Try a wider date range or reset the filters.');
    line(q('#page'),'Page '+(page+1)+' of '+Math.ceil(display.length/pageSize));
    q('#prev').disabled=page===0;
    q('#next').disabled=(page+1)*pageSize>=display.length;
    for(const matches of display.slice(page*pageSize,(page+1)*pageSize)){
      const first=matches[0],{g,m}=first;
      const card=el('article');
      const player=side=>{
        const p=insightData.player(g[side]);
        const row=el('div');
        row.className='gallery-player';
        const dot=el('span');dot.className='side '+side;
        row.append(dot,el('strong',p.name),el('small',p.rating||''));
        return row;
      };
      const top=player(g.mine==='white'?'black':'white');
      const result=el('b',g.result);
      result.className=g.result.toLowerCase();
      const bottom=player(g.mine);
      bottom.append(result);
      const board=el('button');
      board.className='mini-board';
      board.setAttribute('aria-label','Replay '+m.san+' against '+g.opponent.name);
      board.onclick=()=>position(first,false);
      const chess=new ReviewChess(m.fen);
      const move=chess.move(m.lan);
      board.style.setProperty('--grade',TAG_COLOR[m.tag]);
      for(let i=0;i<64;i++){
        const n=g.mine==='black'?63-i:i;
        const key='abcdefgh'[n%8]+(8-Math.floor(n/8));
        const square=el('span');
        const p=chess.get(key);
        if(key===move.from || key===move.to)square.className='marked';
        if(p){
          const img=el('img');img.alt='';img.draggable=false;
          img.src='insights-art/'+p.color+p.type.toUpperCase()+'.svg';
          square.append(img);
        }
        if(key===move.to)square.append(icon(m.tag));
        board.append(square);
      }
      const moves=el('div');moves.className='game-moves';
      for(const row of matches){
        const x=row.m;
        const chip=el('button');
        const notation=x.fen.split(' ')[5]+(x.color==='w'?'. ':'... ')+x.san;
        const evaluation=x.mate!=null?(x.mate?'M'+x.mate:'#'):Number.isFinite(x.cp)?(x.cp/100).toFixed(2):'';
        chip.title=TAG_LABEL[x.tag]+' · '+notation+(evaluation?' · '+evaluation:'');
        chip.setAttribute('aria-label',chip.title);
        chip.append(icon(x.tag),document.createTextNode(notation));
        chip.onclick=()=>position(row,false);
        moves.append(chip);
      }
      const meta=el('div');meta.className='gallery-meta';
      meta.append(el('small',[g.day+(g.date?'':'*'),platforms[g.site],g.speed,g.control].filter(Boolean).join(' · ')));

      const analyze=el('a','Analyze');
      analyze.href='./#analysis';
      analyze.onclick=()=>{
        sessionStorage.setItem('reviewGame',JSON.stringify({start:g.moves[0].fen,result:g.result,mine:g.mine,ply:m.ply,moves:g.moves.map(v=>[v.lan,v.tag])}));
      };
      meta.append(analyze);
      const url=link(g,m.ply);
      if(url){
        const open=el('a','Open ↗');
        open.href=url;open.target='_blank';open.rel='noreferrer';
        meta.append(open);
      }
      card.append(top,board,bottom,moves,meta);
      body.append(card);
    }
  }
  let stopPlayback=()=>{};
  q('dialog').addEventListener('close',()=>{if(!q('dialog').open)stopPlayback();});
  function position({g,m},solve){
    stopPlayback();
    q('#playback').hidden=solve;
    q('#tryPosition').hidden=solve || m.tag!=='miss';
    q('#tryPosition').onclick=()=>{
      current=practice.findIndex(row=>row.g.id===g.id && row.m.ply===m.ply);
      position({g,m},true);
    };
    const board=new ReviewChess(m.fen);
    const root=q('#board');
    q('dialog').classList.toggle('practicing',solve);
    q('#training').hidden=!solve;
    q('#ground').hidden=!solve;
    q('#answer').hidden=solve;
    const preview=q('#preview');
    preview.className=g.site;
    const top=g.mine==='white'?'black':'white';
    function playerRow(id,side){
      const p=insightData.player(g[side]);
      const dot=el('span');dot.className='side '+side;
      q(id).replaceChildren(dot,el('strong',p.name),el('span',p.rating?(g.site==='chesscom'?'('+p.rating+')':p.rating):''));
    }
    playerRow('#playerTop',top);playerRow('#playerBottom',g.mine);
    const bar=q('#evaluation');
    bar.hidden=solve || (m.cp==null && m.mate==null);
    const sign=m.mate===0?(m.color==='w'?1:-1):Math.sign(m.mate??m.cp);
    const white=m.mate!=null?(sign>0?1:0):1/(1+Math.exp(-.00368208*m.cp));
    bar.firstElementChild.style.height=(100*white)+'%';
    bar.classList.toggle('reverse',g.mine==='black');
    const label=bar.lastElementChild;
    label.textContent=m.mate!=null?'#'+(Math.abs(m.mate)||''):Math.abs(m.cp/100).toFixed(1);
    label.style.color=sign<0?'white':'#222';
    label.style.top=(sign<0)===(top==='black')?'1%':'auto';
    label.style.bottom=label.style.top==='auto'?'1%':'auto';
    q('#swap').hidden=solve||g.site!=='chesscom';
    q('#swap').onclick=async()=>{
      if(!confirm('Swap the player names for this game and recalculate your moves?'))return;
      const stored=games.find(item=>item.id===g.id);
      const changed={...stored,white:stored.black,black:stored.white,verified:true,version:0};
      if(!await insightStore.replace(stored,changed)){messageBoard('Game updated. Reopen the position and retry.');return;}
      q('dialog').close();await load();
    };
    line(q('#positionTitle'),solve?'Overlooked practice':m.san+' · '+TAG_LABEL[m.tag]);
    line(q('#prompt'),(g.mine==='white'?'White':'Black')+(solve?' to play':' vs '+g.opponent.name)+' · '+g.day);
    messageBoard(solve?'Choose a piece, then its destination.':'You played '+m.san+'.');
    function messageBoard(text){line(q('#answer'),text);}
    function paint(hl=[],tag=solve?null:m.tag){
      root.replaceChildren();
      for(let i=0;i<64;i++){
        const n=g.mine==='black'?63-i:i;
        const key='abcdefgh'[n%8]+(8-Math.floor(n/8));
        const p=board.get(key);
        const square=el('button');
        square.dataset.square=key;
        if(p){
          const img=el('img');img.alt='';img.draggable=false;
          img.src='insights-art/'+p.color+p.type.toUpperCase()+'.svg';
          square.append(img);
        }
        if(tag && key===hl[1])square.append(icon(tag));
        square.setAttribute('aria-label',key+(p?' '+p.color+p.type:''));
        square.classList.toggle('dark',(n%8+Math.floor(n/8))%2===1);
        square.classList.toggle('lightpiece',p?.color==='w');
        square.classList.toggle('pick',hl.includes(key));
        if(i%8===0)square.append(el('small',key[1]));
        if(i>=56){const file=el('small',key[0]);file.className='file';square.append(file);}
        root.append(square);
      }
    }
    if(solve){
      if(!q('dialog').open)q('dialog').showModal();
      stopPlayback=startPractice({board,root:q('#ground'),icon,g,m,restart:()=>position({g,m},true)});
    }
    else{
      const move=board.move(m.lan);
      const play=q('#playMove');
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      const noScore=bar.hidden;
      const routes=[[move.from,move.to]];
      if(move.isKingsideCastle() || move.isQueensideCastle()){
        const rank=move.from[1],short=move.isKingsideCastle();
        routes.push([(short?'h':'a')+rank,(short?'f':'d')+rank]);
      }
      const tile=s=>root.querySelector('[data-square="'+s+'"]');
      let timer,after=true,playing=false;
      function frame(next){
        if(next!==after){if(next)board.move(m.lan);else board.undo();}
        after=next;
        paint(after?[move.from,move.to]:[move.from]);
        bar.hidden=noScore || !after;
        messageBoard(after?'You played '+m.san+'.':'Before '+m.san+' · '+(m.color==='w'?'White':'Black')+' to play');
        q('#beforeMove').setAttribute('aria-pressed',String(!after));
        q('#afterMove').setAttribute('aria-pressed',String(after));
      }
      function stop(){
        clearTimeout(timer);
        playing=false;
        play.textContent='Replay';
        for(const a of root.getAnimations({subtree:true}))a.cancel();
      }
      stopPlayback=stop;
      function cycle(){
        frame(false);
        timer=setTimeout(()=>{
          if(!reduced)for(const [from,to] of routes){
            const img=tile(from).querySelector('img');
            const a=tile(from).getBoundingClientRect(),b=tile(to).getBoundingClientRect();
            img.style.cssText='position:relative;z-index:3';
            img.animate([{transform:'translate(0,0)'},{transform:'translate('+(b.x-a.x)+'px,'+(b.y-a.y)+'px)'}],
              {duration:380,easing:'ease-in-out',fill:'forwards'});
          }
          timer=setTimeout(()=>{frame(true);timer=setTimeout(cycle,2200);},reduced?0:380);
        },1200);
      }
      function start(){playing=true;play.textContent='Pause';cycle();}
      play.onclick=()=>{if(playing){stop();frame(after);}else start();};
      q('#beforeMove').onclick=()=>{stop();frame(false);};
      q('#afterMove').onclick=()=>{stop();frame(true);};
      q('#saveGif').onclick=async()=>{
        stop();frame(false);
        const before=root.cloneNode(true);
        frame(true);
        try{await saveMoveGif(before,root.cloneNode(true),routes,m.lan);}
        catch{messageBoard('Unable to save the animation.');}
      };
      if(reduced){stop();frame(true);}else start();
    }
    if(!q('dialog').open)q('dialog').showModal();
  }
  q('#close').onclick=()=>q('dialog').close();
  q('#practice').onclick=q('#another').onclick=()=>{
    if(practice.length){current=(current+1)%practice.length;position(practice[current],true);}
  };
  q('#all').onclick=()=>{page=0;selected='all';render();};
  q('#prev').onclick=()=>{page--;gallery();q('#heading').scrollIntoView();};
  q('#next').onclick=()=>{page++;gallery();q('#heading').scrollIntoView();};
  q('#filters').oninput=({target})=>{
    page=0;
    if(target.id==='filterPeriod' && target.value!=='custom'){
      q('[name=from]').value=q('[name=to]').value='';
    }else if(target.type==='date')q('#filterPeriod').value='custom';
    render();
  };
  q('#filters').onreset=()=>{page=0;selected='all';setTimeout(render);};
  q('#regrade').onclick=()=>refresh('cached');
  q('#outdated').onclick=()=>refresh('outdated');
  q('#reanalyze').onclick=()=>refresh('all');
  function savedStatus(){
    const mine=games.filter(g=>insightData.side(g,accounts));
    const old=mine.filter(g=>g.version!==insightData.version).length;
    q('#outdated').hidden=!old;
    for(const id of ['#regrade','#outdated','#reanalyze'])q(id).disabled=refreshing||!mine.length;
    return amount(mine.length,'saved game')+(old?' · '+old+' with older classifications':'');
  }
  async function refresh(mode){
    if(refreshing)return;
    const fresh=mode!=='cached';
    const profiles={...accounts};
    const pending=games.filter(g=>insightData.side(g,profiles) && (mode!=='outdated' || g.version!==insightData.version))
      .sort((a,b)=>Number(!!b.evidence)-Number(!!a.evidence));
    const status=q('#refreshStatus');
    if(!pending.length){line(status,'No pending reviews.');return;}
    let count=0,failed=0,missing=0,painted=0;
    refreshing=true;
    savedStatus();
    const show=extra=>line(status,'Updated '+count+' / '+pending.length+' games'+
      (missing?' · '+missing+' missing saved lines (unchanged)':'')+
      (failed?' · '+failed+' skipped':'')+(extra?' · '+extra:''));
    const workers=[];
    // Recent on-board reviews may still have the missing principal variations.
    const recent=new Map();
    const indices=new Map(games.map((g,i)=>[g.id,i]));
    let cursor=0;
    async function run(){
      const refreshWorker=new Worker('insights-refresh.js');
      workers.push(refreshWorker);
      while(cursor<pending.length){
        let game=pending[cursor++];
        const rows=recent.get(game.id);
        if(!game.evidence && rows && game.moves.every((m,i)=>rows[i]?.fen===m.fen &&
            (!game.deep || rows[i].deep) && rows[i].result?.lines?.length)){
          game={...game,evidence:insightData.pack(game.moves.map((_,i)=>rows[i].result))};
        }
        if(!fresh && !game.evidence){missing++;continue;}
        show(fresh?'Running Stockfish':'Rechecking saved lines');
        const reply=await new Promise((resolve,reject)=>{
          refreshWorker.onmessage=({data})=>data.text?show(data.text.split(' · ').at(-1)):resolve(data);
          refreshWorker.onerror=()=>reject(Error('Could not start background analysis.'));
          refreshWorker.postMessage({game,accounts:profiles,fresh});
        });
        if(reply.missing){missing++;continue;}
        if(reply.error){failed++;continue;}
        if(await insightStore.replace(game,reply.result)){
          const i=indices.get(game.id);
          if(games[i]?.id===game.id)games[i]=reply.result;
          else {
            const index=games.findIndex(g=>g.id===game.id);
            if(index>=0)games[index]=reply.result;
          }
          count++;
        }else failed++;
        if(performance.now()-painted>900){render();painted=performance.now();}
      }
    }
    try{
      if(!fresh && pending.some(g=>!g.evidence) && webStorage.local.getKeys){
        const prefix='review-sf19-';
        const keys=(await webStorage.local.getKeys()).filter(key=>key.startsWith(prefix));
        const saved=await webStorage.local.get(keys);
        for(const key of keys.sort((a,b)=>(saved[a]?.time||0)-(saved[b]?.time||0)))
          recent.set(key.slice(prefix.length).split('@')[0],saved[key]?.rows);
      }
      const lanes=Math.min(pending.length,insightImport.concurrency());
      const results=await Promise.allSettled(Array.from({length:lanes},run));
      const failure=results.find(r=>r.status==='rejected');
      if(failure)throw failure.reason;
      show(failed?'Some games could not be updated':'Complete');
    }catch(e){show(e.message);}
    finally{
      workers.forEach(w=>w.terminate());refreshing=false;
      savedStatus();
      render();
    }
  }
  async function load(){
    const settings=await webStorage.local.get(['insightsUser-lichess','insightsUser-chesscom']);
    for(const key of ['lichess','chesscom'])accounts[key]=q('#'+key).value=settings['insightsUser-'+key]||'';
    q('#accounts').open=!accounts.lichess&&!accounts.chesscom;
    line(q('summary'),'Player profiles · '+([accounts.lichess,accounts.chesscom].filter(Boolean).join(' / ')||'Set your usernames'));
    games=(await insightStore.all()).sort((a,b)=>(b.date||b.savedAt)-(a.date||a.savedAt));
    q('#export').disabled=!games.length;
    render();
    if(!refreshing)line(q('#refreshStatus'),savedStatus());

  }
  q('#profile').onsubmit=async e=>{
    e.preventDefault();
    await webStorage.local.set({'insightsUser-lichess':q('#lichess').value.trim(),'insightsUser-chesscom':q('#chesscom').value.trim()});
    await load();message('Player profiles saved.');
  };
  q('#export').onclick=()=>{
    const data={format:'chess-analyzer-insights-1',games:games.filter(g=>insightData.side(g,accounts)),accounts};
    if(!data.games.length)return message('Set a matching username before creating a backup.');
    const a=el('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    a.download='my-insights-'+new Date().toISOString().slice(0,10)+'.json';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
  q('#filePeriod').onchange=()=>{q('#fileHint').hidden=q('#filePeriod').value!=='all';};
  q('#import').onclick=()=>q('#file').click();
  q('#file').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    e.target.value='';
    const since=insightData.since(q('#filePeriod').value);
    busy=q('#import').disabled=true;
    try{
      const text=await file.text();
      if(text.trimStart().startsWith('{')){
        const data=JSON.parse(text);
        const restored=insightImport.restore(data).filter(g=>!since || ((g.date||g.savedAt)>=since && (g.date||g.savedAt)<=Date.now()));
        const settings={};
        for(const site of ['lichess','chesscom'])if(!accounts[site] && typeof data.accounts?.[site]==='string')settings['insightsUser-'+site]=data.accounts[site].slice(0,50);
        await webStorage.local.set(settings);
        await insightStore.save(restored,true);
        message(amount(restored.length,'game')+' in the selected range. Existing games were preserved.');
      }else{
        if(!accounts.lichess&&!accounts.chesscom)throw Error('Save your username before importing a PGN.');
        await insightImport.pgn(text,message,accounts,undefined,since);
      }
    }catch(error){message('Import stopped. '+error.message);}
    finally{busy=q('#import').disabled=false;await load();}
  };
  webStorage.onChanged.addListener((c,area)=>{

    if(area==='local' && c.insightsUpdated && !busy)load().catch(e=>message(e.message));
  });
  load().catch(e=>message(e.message));
})();
