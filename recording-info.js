// Only the library summary is cached. Never store the private Lichess player URL.
globalThis.recordingInfo=(()=>{
  const key=id=>'video-info:'+id;
  const speeds=['Bullet','Blitz','Rapid','Classical','Daily','Other'];
  // Lichess estimates duration using 40 moves per side.
  function lichessPgnSpeed(control){
    const match=control?.match(/^(\d+)(?:\+(\d+))?$/);
    if(!match)return 'Other';
    const seconds=Number(match[1])+40*Number(match[2]||0);
    return seconds<180?'Bullet':seconds<480?'Blitz':seconds<1500?'Rapid':'Classical';
  }
  function format(speed,clock) {
    const known={ultrabullet:'Bullet',bullet:'Bullet',blitz:'Blitz',rapid:'Rapid',
      classical:'Classical',correspondence:'Daily',daily:'Daily'};
    if (known[speed?.toLowerCase()]) return known[speed.toLowerCase()];
    if (!clock || !Number.isFinite(clock.initial)) return;
    const seconds=clock.initial+40*(clock.increment||0);
    return seconds<180?'Bullet':seconds<600?'Blitz':'Rapid';
  }
  function drawReason(game) {
    if (!game.moves || !['standard','fromPosition',undefined].includes(game.variant)) return;
    try {
      const board=new ReviewChess(game.initialFen || undefined);
      for (const move of game.moves.trim().split(/\s+/)) board.move(move);
      if (board.isStalemate()) return 'Stalemate';
      if (board.isInsufficientMaterial()) return 'Insufficient material';
      if (board.isDrawByFiftyMoves()) return 'Fifty-move rule';
      if (board.isThreefoldRepetition()) return 'Threefold repetition';
    } catch { /* No reliable reason for a partial move list. */ }
  }
  function lichess(game) {
    function player(side) {
      const p=game.players?.[side];
      const name=p?.user?.name || p?.name || (p?.aiLevel && 'Stockfish level '+p.aiLevel);
      return name ? name+(p.rating?' ('+p.rating+')':'') : undefined;
    }
    const reasons={mate:'Checkmate',resign:'Resignation',stalemate:'Stalemate',
      outoftime:'Time expired',timeout:'Left the game',cheat:'Fair play',variantEnd:'Variant ending',
      aborted:'Aborted',noStart:'No start'};
    const {status,clock}=game;
    const draw=!game.winner && ['draw','stalemate','outoftime','timeout','variantEnd'].includes(status);
    return {white:player('white'),black:player('black'),speed:format(game.speed,clock),
      whiteDiff:game.players?.white?.ratingDiff,blackDiff:game.players?.black?.ratingDiff,
      control:clock ? (clock.initial/60)+'+'+clock.increment : game.daysPerTurn ? game.daysPerTurn+' days' : undefined,
      rated:game.rated, date:game.createdAt, result:game.winner || (draw?'draw':undefined),
      reason:status==='draw'?drawReason(game):reasons[status],
      complete:!!status && !['created','started'].includes(status)};
  }
  function chessCom(doc,board) {
    const text=el=>el?.textContent?.replace(/\s+/g,' ').trim();
    function player(side) {
      const el=doc.querySelector('#player-'+side+',.player-'+side+',[data-player-position="'+side+'"]');
      const name=text(el?.querySelector('[data-cy="player-username"],[class*="username"],a[href*="/member/"]'));
      const rating=text(el?.querySelector('[class*="rating"]'))?.match(/\d{2,4}/)?.[0];
      return name ? name+(rating?' ('+rating+')':'') : text(el)?.match(/^.{1,32} \(\d{2,4}\)$/)?.[0];
    }
    const sideColor=side=>{
      const row=doc.querySelector('#player-'+side+',.player-'+side+',[data-player-position="'+side+'"]');
      return row?.getAttribute?.('data-player-color') || row?.getAttribute?.('data-color') ||
        row?.querySelector?.('[data-player-color]')?.getAttribute?.('data-player-color');
    };
    const bottom=sideColor('bottom'),top=sideColor('top');
    const flip=['white','black'].includes(bottom)?bottom==='black':
      ['white','black'].includes(top)?top==='white':board?.closest('.flipped');
    const white=player(flip?'top':'bottom'), black=player(flip?'bottom':'top');
    const details=text(doc.querySelector('.game-over-modal-content,.game-over-modal,[data-cy="game-over-modal"]')) || '';
    const score=text(doc.querySelector('.game-result,[class*="move-list-result"],.result-row')) || '';
    const result=(score+' '+details).replace(/\s/g,'').match(/1-0|0-1|½-½|1\/2-1\/2/)?.[0];
    const reason=[[/checkmate/i,'Checkmate'],[/resign/i,'Resignation'],[/on time|timeout|time expired/i,'Time expired'],
      [/stalemate/i,'Stalemate'],[/repetition/i,'Repetition'],[/50.move|fifty.move/i,'Fifty-move rule'],
      [/insufficient/i,'Insufficient material'],[/agreement/i,'Agreement'],[/abandon/i,'Abandonment']]
      .find(([pattern])=>pattern.test(details+' '+score))?.[1];
    const label=text(doc.querySelector('[data-cy="time-control"],[class*="time-control"],[class*="game-info-header"]')) || '';
    const control=label.match(/\b(\d+(?:\.\d+)?)\s*(?:\+|\|)\s*(\d+)\b/);
    const type=label.match(/\b(bullet|blitz|rapid|daily|classical)\b/i)?.[1];
    return {white,black,reason,control:control && control[1]+'+'+control[2],
      rated:/\bunrated\b/i.test(label)?false:/\brated\b/i.test(label)?true:undefined,
      speed:format(type,control && {initial:60*Number(control[1]),increment:Number(control[2])}),
      result:result==='1-0'?'white':result==='0-1'?'black':result?'draw':undefined};
  }
  async function save(id,fields) {
    const name=key(id);
    const current=(await chrome.storage.local.get(name))[name] || {};
    for (const [k,v] of Object.entries(fields)) if (v!=null && v!=='') current[k]=v;
    await chrome.storage.local.set({[name]:current});
    return current;
  }
  return {key,speeds,lichess,chessCom,save,lichessPgnSpeed};
})();
