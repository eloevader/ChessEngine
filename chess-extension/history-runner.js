// One archive request and one background engine at a time, independent of tab reviews.
globalThis.historyRunner=(()=>{
  let active;
  const cc='https://api.chess.com/pub/player/';
  async function get(url,signal,ndjson=false){
    const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(90000)]),
      credentials:'omit',headers:{Accept:ndjson?'application/x-ndjson':'application/json'}});
    if(response.status===429)throw Error('Rate limited. Wait at least one minute before resuming.');
    if(!response.ok)throw Error('Archive request failed ('+response.status+'). Check the saved username.');
    if(!ndjson)return response.json();
    return (await response.text()).split(/\r?\n/).filter(s=>s.trim()).map(s=>JSON.parse(s));
  }
  async function batch(state,signal){
    const site=state.sites[0],name=encodeURIComponent(state.accounts[site].toLowerCase());
    const since=state.since||0,end=state.end||Infinity;
    if(site==='lichess'){
      if(state.until<since)return null;
      const rows=await get('https://lichess.org/api/games/user/'+name+'?max=50&sort=dateDesc&finished=true&ongoing=false&pgnInJson=true&clocks=false&evals=false&until='+state.until+(since?'&since='+since:''),signal,true);
      if(!rows.length)return null;
      const until=Math.min(...rows.map(g=>g.createdAt))-1;
      if(!Number.isFinite(until)||until>=state.until)throw Error('Unexpected Lichess archive dates.');
      return {next:{until},games:rows.filter(g=>g.createdAt>=since && g.createdAt<=end).map(g=>({
        id:g.id,pgn:g.pgn,eligible:g.variant==='standard'&&!['started','created','aborted','noStart'].includes(g.status),
        meta:{date:g.createdAt,speed:recordingInfo.lichess({speed:g.speed}).speed||'Other'}
      }))};
    }
    const base=cc+name+'/games/';
    if(!state.months){
      const {archives}=await get(base+'archives',signal);
      state.months=archives.map(url=>url.match(/\/(\d{4}\/\d{2})$/)?.[1]).sort().reverse();
      if(state.months.some(m=>!m))throw Error('Unexpected archive format.');
      const monthKey=ms=>new Date(ms).toISOString().slice(0,7).replace('-','/');
      state.months=state.months.filter(m=>m>=monthKey(since) && (!state.end || m<=monthKey(end)));
    }
    if(!state.months.length)return null;
    const {games}=await get(base+state.months[0],signal);
    return {next:{months:state.months.slice(1)},games:games.filter(g=>g.end_time*1000>=since && g.end_time*1000<=end)
      .sort((a,b)=>b.end_time-a.end_time).map(g=>{
      const match=g.url?.match(/\/game\/(live|daily)\/(\d+)/);
      return {id:match&&'chesscom-'+match[1]+'-'+match[2],pgn:g.pgn,eligible:g.rules==='chess'&&!!g.end_time,
        meta:{date:g.end_time*1000,speed:recordingInfo.lichess({speed:g.time_class}).speed||'Other'}};
    })};
  }
  async function run(s,signal,publish){
    const engines=[];
    try{
      while(s.sites.length){
        signal.throwIfAborted();
        const site=s.sites[0];
        s.label=(site==='lichess'?'Lichess':'Chess.com')+' · '+s.accounts[site];
        await publish(s);
        const page=await batch(s,signal);
        if(!page){s.sites.shift();s.index=0;continue;}
        for(;s.index<page.games.length;){
          signal.throwIfAborted();
          const g=page.games[s.index];
          if(!g.eligible)s.skipped++;
          else if(!g.pgn||insightData.siteOf(g.id)!==site){
            if(!page.games.some(item=>item.eligible&&item.pgn&&insightData.siteOf(item.id)===site))
              throw Error('This archive page has no usable PGNs. Please retry later.');
            s.skipped++;
            s.reason='Missing PGN or archive ID.';
          }
          else if(await insightStore.has(g.id)){
            if(site==='chesscom')await insightStore.reconcile(g.id,g.pgn);
            s.existing++;
          }
          else{
            const result=await insightImport.pgn(g.pgn,()=>{},s.accounts,{engines,signal,id:g.id,meta:g.meta});
            s.done+=result.done;
            s.skipped+=result.skipped;
            if(result.reason)s.reason=result.reason;
          }
          s.index++;
          if(s.index%25===0 || (g.eligible && s.done!==s.reported)){
            s.reported=s.done;
            await publish(s);
          }
        }
        Object.assign(s,page.next,{index:0});
        await publish(s);
        if(page.games.length<50)await new Promise(r=>setTimeout(r,1000));
      }
      s.status='Complete';
    }catch(e){
      s.status='Paused';
      if(!signal.aborted)s.error=e.message;
    }finally{
      engines.forEach(e=>e.worker.terminate());
      await publish(s);
    }
  }
  function start(state,publish){
    if(active)throw Error('A history analysis is already running.');
    active=new AbortController();
    state.status='Running';
    delete state.error;
    run(state,active.signal,publish).catch(console.error).finally(()=>active=null);
  }
  return {start,batch,run,pause:()=>active?.abort(),running:()=>!!active};
})();
if(globalThis.chrome?.runtime?.onMessage)chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m.type!=='HISTORY_ENGINE'||sender.id!==chrome.runtime.id)return;
  try{
    if(m.action==='pause')historyRunner.pause();
    if(m.state)historyRunner.start(m.state,async state=>{
      const response=await chrome.runtime.sendMessage({type:'HISTORY_PROGRESS',state});
      if(!response?.ok)throw Error('Could not save progress.');
    });
    reply({running:historyRunner.running()});
  }catch(e){reply({error:e.message});}
});
