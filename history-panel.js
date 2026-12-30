(()=>{
  const q=id=>document.getElementById(id);
  const options=q('historyOptions'),status=q('historyStatus'),start=q('syncHistory');
  let job;
  const control=(action,sites)=>webHistory({action,sites,since:action==='start'?insightData.since(q('historyPeriod').value):undefined});
  function display(s,running=s?.status==='Running'){
    job=s;
    const resumable=!!s?.sites.length && !running;
    start.hidden=running;
    q('pauseHistory').hidden=!running;
    q('resumeHistory').hidden=!resumable;
    if(running)options.hidden=true;
    status.textContent=s?[resumable?'Paused':s.status,s.label,s.since?'Since '+new Date(s.since).toLocaleDateString():'All time',s.done+' analyzed',s.existing+' already saved',
      s.skipped+' skipped',s.reason&&'Last skip: '+s.reason,s.error].filter(Boolean).join(' · '):'';
  }
  async function act(action,sites){
    try{
      
      const result=await control(action,sites);
      if(result.error)throw Error(result.error);
      if(action==='pause')status.textContent='Pausing…';
      else options.hidden=true;
    }catch(e){status.textContent=e.message;}
  }
  start.onclick=async()=>{
    options.hidden=!options.hidden;
    if(options.hidden)return;
    const settings=await webStorage.local.get(['insightsUser-lichess','insightsUser-chesscom']);
    for(const [id,key] of [['syncLi','lichess'],['syncCc','chesscom']]){
      const name=settings['insightsUser-'+key];
      q(id).disabled=!name;
      q(id).checked=!!name;
      q(id).nextSibling.textContent=' '+(key==='lichess'?'Lichess':'Chess.com')+' · '+(name||'Save your profile first');
    }
    if(q('syncLi').disabled&&q('syncCc').disabled)q('accounts').open=true;
  };
  options.onsubmit=e=>{
    e.preventDefault();
    const sites=[q('syncLi').checked&&'lichess',q('syncCc').checked&&'chesscom'].filter(Boolean);
    if(!sites.length){status.textContent='Select a saved profile first.';return;}
    if(job?.sites.length&&!confirm('Replace the paused job? Saved games will be kept.'))return;
    act('start',sites);
  };
  q('resumeHistory').onclick=()=>act('resume',job.sites);
  q('pauseHistory').onclick=()=>act('pause');
  webStorage.onChanged.addListener((changes,area)=>{
    if(area==='local'&&changes.historyJob)display(changes.historyJob.newValue);
  });
  webStorage.local.get('historyJob').then(async({historyJob})=>{
    if(historyJob && !job){
      const running=historyJob.status==='Running'&&(await control('status').catch(()=>null))?.running;
      if(!job)display(historyJob,running);
    }
  });
})();
