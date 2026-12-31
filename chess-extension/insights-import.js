globalThis.insightImport=(()=>{
  function concurrency(){
    const cores=globalThis.navigator?.hardwareConcurrency||2;
    const memory=globalThis.navigator?.deviceMemory||4;
    return cores>=8 && memory>=8?3:cores>=4 && memory>=4?2:1;
  }
  // Keep the same engine and position cache across archive games.
  const savedScores=new Map();
  let classifier;
  function restore(data){
    if(data?.format!=='chess-analyzer-insights-1'||!Array.isArray(data.games))throw Error('Choose a My Insights backup.');
    return data.games.map(g=>{
      if(!insightData.siteOf(g.id)||typeof g.id!=='string'||!Array.isArray(g.moves)||!g.moves.length||
        ![g.white,g.black,g.control,g.speed].every(s=>typeof s==='string' && s.length<=120) ||
        !['white','black','draw','unknown'].includes(g.result) || !Number.isFinite(g.savedAt) ||
        !Number.isFinite(new Date(g.date||g.savedAt).getTime()))throw Error('Invalid backup game.');
      const board=new ReviewChess(g.moves[0].fen);
      const moves=g.moves.map(m=>board.move(m.lan));
      const grades=g.moves.map(m=>({tag:reviewBadges.normalizeTag(m.tag),
        cp:Number.isFinite(m.cp)?m.cp:null,mate:Number.isInteger(m.mate)?m.mate:null,
        best:/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.best)?m.best:null}));
      const game=insightData.build(g.id,g,moves,grades,!!g.deep);
      if(!game)throw Error('Unrecognized move category.');
      return {...game,savedAt:g.savedAt,version:g.version===insightData.version?g.version:0,
        evidence:typeof g.evidence==='string'?g.evidence:null,verified:g.verified===true || game.verified};
    });
  }
  async function parse(text){
    const chess=new ReviewChess();
    chess.loadPgn(text);
    const h=chess.getHeaders(), plies=chess.history({verbose:true});
    if(!plies.length || !h.White || !h.Black || h.White==='?' || h.Black==='?')throw Error('PGN needs players and moves.');
    const result={'1-0':'white','0-1':'black','1/2-1/2':'draw'}[h.Result];
    if(!result)throw Error('Only finished games can be imported.');
    const urls=[h.Link,h.Site].join(' ');
    const li=urls.match(/https:\/\/(?:www\.)?lichess\.org\/(?:game\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?=[/?#\s]|$)/);
    const cc=urls.match(/https:\/\/(?:www\.)?chess\.com\/(?:analysis\/)?game\/(live|daily|master)\/(\d+)/);
    let id=li?.[1] || (cc && 'chesscom-'+cc[1]+'-'+cc[2]);
    if(!id){
      const seed=[h.White,h.Black,h.Date,h.UTCTime,plies[0].before,...plies.map(m=>m.lan)].join('|');
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed));
      id='pgn-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
    }
    const player=c=>h[c]+(/^\d+$/.test(h[c+'Elo'])?' ('+h[c+'Elo']+')':'');
    const time=h.TimeControl?.match(/^(\d+)(?:\+(\d+))?$/);
    const clock=time?{initial:+time[1],increment:+time[2]||0}:null;
    const meta=recordingInfo.lichess({clock});
    const d=(h.UTCDate||h.Date||'').replaceAll('.','-');
    const date=Date.parse(d+'T'+(h.UTCTime||'12:00:00')+'Z');
    const speed=li?recordingInfo.lichessPgnSpeed(h.TimeControl):meta.speed;
    return {id,plies,info:{white:player('White'),black:player('Black'),result,
      speed,control:meta.control,date:Number.isFinite(date)?date:null}};
  }
  async function pgn(text,progress,accounts,job,since=0){
    const games=text.trim().split(/\r?\n(?=\s*\[Event\s+")/).filter(s=>s.trim());
    const review=classifier??=createMoveReview(ReviewChess);
    const engines=job?.engines || (job?.worker?[job]:[]);
    let done=0,skipped=0,reason='';
    try{
      for(const [idx,raw] of games.entries()){
        let parsed;
        try{parsed=job?.parsed || await parse(raw);}catch(e){reason=e.message;skipped++;continue;}
        const {info,plies}=parsed;
        const id=job?.id||parsed.id;
        if(job?.meta)Object.assign(info,job.meta);
        if(since && (!info.date || info.date<since || info.date>Date.now())){
          skipped++;reason='Outside the import range or missing a game date.';continue;
        }
        if(!insightData.side({...info,site:insightData.siteOf(id)},accounts)){
          reason='Check your usernames.';skipped++;continue;
        }
        const scores=job?.scores || [];
        let cursor=scores.length,completed=cursor;
        async function evaluate(lane){
         while(cursor<=plies.length){
          const i=cursor++;
          job?.signal.throwIfAborted();
          progress('Game '+(idx+1)+' of '+games.length+' · Analyzing position '+(++completed)+' of '+(plies.length+1));
          const fen=plies[i]?.before || plies.at(-1).after;
          if(i===plies.length && new ReviewChess(fen).isGameOver()){
            scores[i]=plies.at(-1).san.endsWith('#')?{mate:0}:{cp:0};break;
          }
          const extended=job?.deep || i<plies.length && review.needsClearanceSearch(plies[i],plies[i-1]);
          const key=(extended?'deep ':'quick ')+fen;
          const saved=!job?.fresh && savedScores.get(key);
          if(!engines[lane]){
            const worker=new Worker('stockfish.js');
            engines[lane]={worker,search:createLocalSearch(worker)};
          }
          const engine=engines[lane];
          const {worker,search}=engine;
          const evaluateFen=(position,deep,ms)=>new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(Error('Engine timeout')),engine.ready?20000:60000);
            worker.onerror=()=>{clearTimeout(timer);reject(Error('Stockfish failed to load.'));};
            search(position,deep,ms).then(score=>{clearTimeout(timer);resolve(score);},reject);
          });
          const root=saved || await evaluateFen(fen,extended);
          const result=!review.verifyOffers?root:await review.verifyOffers(plies[i],root,position=>{
            job?.signal.throwIfAborted();
            return evaluateFen(position,true,extended?850:450);
          });
          if(!result)throw Error('No engine evaluation for this position.');
          engine.ready=true;
          scores[i]=result;
          if(savedScores.size>=4096)savedScores.delete(savedScores.keys().next().value);
          savedScores.set(key,result);
         }
        }
        // Refresh workers already run separate games concurrently.
        const lanes=job?.parsed||plies.length<8?1:concurrency();
        await Promise.all(Array.from({length:lanes},(_,i)=>evaluate(i)));
        const grades=plies.map((m,i)=>{
          const before=scores[i],positionAfter=scores[i+1],lines=before.lines;
          const played=lines.find(l=>l.moves[0]===m.lan);
          const after=played?{...played,moves:played.moves.slice(1)}:positionAfter;
          const prev=plies[i-1];
          const decision=review({before,after,positionAfter,lines,fenBefore:m.before,fenAfter:m.after,
            previousFen:prev?.before,twoBack:i>=2?{fen:plies[i-2].before,played:plies[i-2].lan,score:scores[i-2]}:undefined,
            played:m.lan,previousBefore:scores[i-1],previousPlayed:prev?.lan,previousTo:prev?.to,
            site:insightData.siteOf(id),speed:info.speed,
            previousCaptureTo:prev?.captured?prev.to:undefined,rating:insightData.player(info[m.color==='w'?'white':'black']).rating});
          const book=i<30 && reviewOpenings.has(m.after.split(' ').slice(0,4).join(' '));
          return {tag:book && reviewBadges.positive.includes(decision.tag)?'book':decision.tag,
            lines,cp:positionAfter.cp,mate:positionAfter.mate,best:lines[0]?.moves[0]};
        });
        const game=insightData.build(id,info,plies,grades,!!job?.deep);
        if(job?.parsed){
          // A cache-only refresh cannot establish a missing acceptance.
          // Keep those games eligible for the manual outdated-game search.
          if(game && job.scores && plies.some((m,i)=>review.needsOfferSearch(m,scores[i])))
            game.version=0;
          return game;
        }
        if(game)game.verified=true;
        if(game){await insightStore.save([game],!!job,!job);done++;}else skipped++;
      }
      progress(done+' reviewed · '+skipped+' skipped. '+reason);
      return {done,skipped,reason};
    }finally{if(!job)engines.forEach(e=>e.worker.terminate());}
  }
  return {restore,parse,pgn,concurrency};
})();
