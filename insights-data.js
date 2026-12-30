// A game key is public and stable across board orientation, replay and refinement.
globalThis.insightData=(()=>{
  const version=2; // Bump when move rules change.
  const siteOf=id=>/^[a-zA-Z0-9]{8}$/.test(id)?'lichess':
    /^chesscom-(live|daily|master)-\d+$/.test(id)?'chesscom':
    /^pgn-[a-f0-9]{64}$/.test(id)?'pgn':null;
  const clean=s=>String(s??'').trim().toLowerCase();
  function player(label){
    const [,name,rating]=String(label||'').replace(/\s+/g,' ').trim().match(/^(.*?)(?:\s*\((\d{1,4})\??\))?$/);
    return {name:name.trim(),rating:rating?Number(rating):null};
  }
  function side(g,accounts){
    const names=(g.site==='pgn'?[accounts.lichess,accounts.chesscom]:[accounts[g.site]])
      .map(clean).filter(Boolean);
    const match=['white','black'].filter(c=>names.includes(clean(player(g[c]).name)));
    return match.length===1?match[0]:null;
  }
  function link(g,ply){
    if(g.site==='lichess')return 'https://lichess.org/'+g.id+'/'+(g.mine||'white')+'#'+ply;
    if(g.site==='chesscom'){
      const [,type,id]=g.id.split('-');
      return 'https://www.chess.com/analysis/game/'+type+'/'+id+'/analysis?move='+(ply-1);
    }
  }
  function phase(fen,ply){
    const material=fen.split(' ')[0].toLowerCase();
    const pieces=(material.match(/[bnrq]/g)||[]).length;
    if(pieces<=4 || (pieces<=6 && !material.includes('q')))return 'Endgame';
    return ply<=20?'Opening':'Middlegame';
  }
  function pack(grades){
    return grades.every(g=>g.lines?.length) ? JSON.stringify(grades.map(g=>g.lines.map(l=>[l.cp,l.mate,l.depth,l.moves,l.engine,l.acceptances,l.testedMove]))) : null;
  }
  function build(id,info,plies,grades,deep=false){
    const site=siteOf(id);
    if(!site || !info.white || !info.black || !plies.length || plies.some(m=>!m.lan || typeof m.before!=='string') || grades.length!==plies.length ||
        grades.some(m=>!m || !reviewBadges.categories.includes(m.tag)))return null;
    const moves=plies.map((m,i)=>{
      const grade=grades[i];
      return {ply:i+1,san:m.san,lan:m.lan,color:m.before.split(" ")[1],fen:m.before,phase:phase(m.before,i+1),
        tag:grade.tag,cp:grade.cp??null,mate:grade.mate??null,
        best:grade.comparison?.top?.moves?.[0] || grade.best || null};
    });
    const now=Date.now();
    const evidence=pack(grades);
    return {id,site,version,evidence,verified:site==='lichess'||undefined,white:info.white,black:info.black,speed:info.speed||'Other',control:info.control||'',
      result:info.result||'unknown',date:info.date||null,savedAt:now,deep,moves};
  }
  function personal(games,accounts,filters={}){
    const rows=[];
    for(const game of games){
      const mine=side(game,accounts);
      if(!mine)continue;
      const opponent=player(game[mine==='white'?'black':'white']);
      const result=game.result==='draw'?'Draw':game.result==='unknown'?'Unknown':game.result===mine?'Win':'Loss';
      const date=new Date(game.date||game.savedAt);
      const day=new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
      if((filters.site && game.site!==filters.site)||(filters.speed && game.speed!==filters.speed)||
        (filters.color && mine!==filters.color)||(filters.result && result!==filters.result)||
        (filters.from && day<filters.from)||(filters.to && day>filters.to)||
        (filters.min && !(opponent.rating>=+filters.min))||
        (filters.max && (!opponent.rating || opponent.rating>+filters.max))||
        (filters.search && !clean(opponent.name+' '+game.id).includes(clean(filters.search))))continue;
      const g={...game,mine,opponent,result,day};
      for(const m of game.moves)if(m.fen.split(" ")[1]===mine[0] && m.color===mine[0] && (!filters.phase || m.phase===filters.phase))rows.push({g,m});
    }
    return rows;
  }
  const periods={day:'Last 1 day',week:'Last 1 week',month:'Last 1 month',quarter:'Last 3 months',year:'Last 1 year',all:'All time'};
  function since(period,now=Date.now()){
    if(!period || period==='all')return 0;
    if(period==='day'||period==='week')return now-(period==='day'?1:7)*86400000;
    const months={month:1,quarter:3,year:12}[period];
    if(!months)throw Error('Unknown date range');
    const start=new Date(now),day=start.getDate();
    start.setMonth(start.getMonth()-months,1);
    const last=new Date(start.getFullYear(),start.getMonth()+1,0).getDate();
    start.setDate(Math.min(day,last));
    return start.getTime();
  }
  function groupGames(rows){
    const groups=new Map();
    for(const row of rows){
      if(!groups.has(row.g.id))groups.set(row.g.id,[]);
      groups.get(row.g.id).push(row);
    }
    return [...groups.values()];
  }
  function counts(rows){
    const stats=new Map();
    for(const {g,m} of rows)for(const key of ['all',m.tag]){
      if(!stats.has(key))stats.set(key,{moves:0,games:new Set()});
      const s=stats.get(key);
      s.moves++;s.games.add(g.id);
    }
    return stats;
  }
  return {periods,since,groupGames,version,siteOf,player,side,link,phase,build,personal,counts,pack};
})();
