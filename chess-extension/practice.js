// A practice session owns one serial search and never writes to game history.
globalThis.startPractice=function({board,root,icon,g,m,restart}){
  const q=id=>document.getElementById(id);
  const worker=new Worker('stockfish.js'),search=createLocalSearch(worker);
  const review=createMoveReview(ReviewChess);
  const {TAG_LABEL,TAG_COLOR}=reviewBadges;
  let active=true,busy=false,complete=false,free=false,assisted=false,steps=0;
  let marker,incorrect,previous,rootScore,timeout;
  const say=text=>q('feedback').textContent=text;
  const ready=()=>active && !busy && !incorrect && (!complete||free) && board.turn()===m.color && q('promote').hidden;
  const last=()=>sync(previous?.move,previous?.tag);
  const sounds=new Map(['Move','Capture','Check','Checkmate','Castle'].map(name=>[name,new Audio('sounds/'+name+'.mp3')]));
  let muted=false;
  chrome.storage.local.get('moveSounds').then(settings=>{muted=settings.moveSounds==='silent';});
  function cue(move){
    if(muted)return;
    const audio=sounds.get(board.isCheckmate()?'Checkmate':board.isCheck()?'Check':move.captured?'Capture':move.san.startsWith('O-O')?'Castle':'Move');
    audio.currentTime=0;
    audio.play().catch(()=>{});
  }
  function controls(){
    q('steps').value=steps;
    q('goal').textContent=free?'Free play':complete?'Puzzle complete':steps+' of 3 moves';
    q('turn').textContent=busy?'Analyzing…':incorrect?'Try again':ready()?'Your turn':'';
    q('another').textContent=complete?'Next puzzle':'Skip puzzle';
    q('reveal').hidden=complete||!!incorrect;
    q('reveal').disabled=!ready();
    q('retry').hidden=!incorrect;
    q('continue').hidden=!complete||free||board.isGameOver();
    root.classList.toggle('playable',ready());
  }
  function evaluate(score){
    const bar=q('evaluation'),label=bar.lastElementChild;
    bar.hidden=false;
    const sign=score.mate===0?(board.turn()==='b'?1:-1):Math.sign(score.mate??score.cp);
    const white=score.mate!=null?(sign>0?1:0):1/(1+Math.exp(-.00368208*score.cp));
    bar.firstElementChild.style.height=100*white+'%';
    label.textContent=score.mate!=null?'#'+(Math.abs(score.mate)||''):Math.abs(score.cp/100).toFixed(1);
    label.style.color=sign<0?'white':'#222';
    const above=(sign<0)===(g.mine==='white');
    label.style.top=above?'1%':'auto';label.style.bottom=above?'auto':'1%';
    bar.title=sign===0?'Equal':(sign>0?'White':'Black')+' · '+label.textContent;
  }
  function showLine(score){
    evaluate(score);
    const copy=new ReviewChess(board.fen()),san=[];
    for(const code of score.moves||[]){
      try{
        const move=copy.move(code);
        const number=move.before.split(' ')[5];
        san.push((move.color==='w'?number+'. ':!san.length?number+'… ':'')+move.san);
      }catch{break;}
    }
    q('pv').textContent=san.join(' ')||'Game over';
  }
  function fail(){
    if(!active)return;
    clearTimeout(timeout);
    lock();active=false;busy=false;worker.terminate();
    controls();q('turn').textContent='Engine unavailable';
    say('Could not finish the search. Restart this puzzle or skip it.');
  }
  worker.onerror=fail;
  async function analyze(fen){
    if(!active)throw Error();
    timeout=setTimeout(fail,45000);
    const score=await search(fen,true,450);
    clearTimeout(timeout);
    if(!active||!score?.moves?.length)throw Error();
    return score;
  }
  async function play(code,help=false){
    const human=board.turn()===m.color;
    // A played move can be shown and heard while the initial search finishes.
    if(!code)rootScore=await rootScore;
    if(!active)return;
    const move=board.move(code||rootScore.moves[0]);
    if(human){sync(move);cue(move);say('You played '+move.san+'.');}
    const before=await rootScore;
    if(!active)return;
    rootScore=before;
    const over=board.isGameOver(),mate=board.isCheckmate();
    const after=over?(mate?{mate:0}:{cp:0}):await analyze(board.fen());
    const verified=await review.verifyOffers(move,before,analyze);
    if(!active)return;
    const line=verified.lines.find(l=>l.moves[0]===move.lan);
    const decision=review({before,lines:verified.lines,played:move.lan,
      after:line?{...line,moves:line.moves.slice(1)}:after,positionAfter:after,
      fenBefore:move.before,fenAfter:move.after,site:g.site,speed:g.speed,
      rating:insightData.player(g[move.color==='w'?'white':'black']).rating,
      previousFen:previous?.move.before,twoBack:previous?.earlier,
      previousBefore:previous?.score,previousPlayed:previous?.move.lan,
      previousTo:previous?.move.to,previousCaptureTo:previous?.move.captured?previous.move.to:undefined});
    const tag=mate?'best':decision.tag;
    const row=document.createElement('div');
    const name=document.createElement('strong');
    name.textContent=move.san;
    const grade=document.createElement('span');
    grade.textContent=TAG_LABEL[tag]||'Unrated';
    grade.style.color=TAG_COLOR[tag]||'inherit';
    row.append(human?'You':'Engine',name,grade);
    if(TAG_COLOR[tag])row.append(icon(tag));
    row.title=decision.explanation||'';
    q('playedLine').append(row);
    q('playedLine').scrollTop=q('playedLine').scrollHeight;
    sync(move,tag);
    if(!human)cue(move);
    evaluate(after);
    if(human && !free && !mate && move.lan!==before.moves[0]){
      lock();incorrect=row;
      say(move.san+' was not the first choice. Retry from the same position.');
      return;
    }
    previous={move,score:before,tag,earlier:previous&&{fen:previous.move.before,played:previous.move.lan,score:previous.score}};
    rootScore=after;
    if(human&&!free){steps++;assisted||=help;}
    showLine(after);
    if(over){
      lock();complete=true;
      say(move.san+' · '+(mate?'Checkmate.':'Draw.')+(assisted?' Assisted.':''));
    }else if(human){
      say(move.san+' · Stockfish is replying…');
      await new Promise(resolve=>setTimeout(resolve,300));
      if(active)await play();
    }else if(!free && steps>=3){
      lock();complete=true;
      say(assisted?'Line completed with assistance.':'Three correct moves. Puzzle solved!');
    }else say('Stockfish played '+move.san+'. Your move.');
  }
  async function submit(code,help=false){
    if(!ready())return;
    busy=true;controls();
    try{await play(code,help);}
    catch{fail();}
    finally{if(active){busy=false;controls();if(ready())ground.playPremove();}}
  }
  function destinations(){
    const map=new Map();
    if(board.turn()===m.color)for(const move of board.moves({verbose:true})){
      if(!map.has(move.from))map.set(move.from,[]);
      const list=map.get(move.from);
      if(!list.includes(move.to))list.push(move.to);
      if(move.flags.includes('k'))list.push('h'+move.from[1]);
      if(move.flags.includes('q'))list.push('a'+move.from[1]);
    }
    return map;
  }
  function lock(){
    ground.cancelPremove();
    ground.set({movable:{color:undefined,dests:new Map()}});
  }
  function sync(move,tag){
    ground.set({fen:board.fen(),turnColor:board.turn()==='w'?'white':'black',
      check:board.isCheck(),lastMove:move?[move.from,move.to]:undefined,
      movable:{color:g.mine,dests:destinations()}});
    marker?.remove();
    if(move && TAG_COLOR[tag]){
      const x=move.to.charCodeAt(0)-97,y=8-Number(move.to[1]);
      marker=icon(tag);
      marker.style.left=((g.mine==='white'?x:7-x)*12.5+7.4)+'%';
      marker.style.top=((g.mine==='white'?y:7-y)*12.5+.1)+'%';
      root.append(marker);
    }
  }
  function choose(from,to){
    if(!active)return;
    if(!ready()){last();return;}
    if(board.get(from)?.type==='k' && board.get(to)?.color===m.color)to=(to[0]==='h'?'g':'c')+to[1];
    const moves=board.moves({square:from,verbose:true}).filter(v=>v.to===to);
    if(!moves.length){last();return;}
    if(moves.length===1)return submit(moves[0].lan);
    lock();
    const chooser=q('promote');
    chooser.hidden=false;controls();chooser.replaceChildren();
    for(const move of [...moves,null]){
      const button=document.createElement('button');
      button.textContent=move?({q:'Queen',r:'Rook',b:'Bishop',n:'Knight'})[move.promotion]:'Cancel';
      button.onclick=()=>{chooser.hidden=true;controls();if(move)submit(move.lan);else last();};
      chooser.append(button);
    }
  }
  const ground=PracticeBoard.Chessground(root,{
    fen:board.fen(),orientation:g.mine,turnColor:g.mine,check:board.isCheck(),
    movable:{color:g.mine,free:false,dests:destinations(),events:{after:choose}},
    premovable:{enabled:true,showDests:true},blockTouchScroll:true,disableContextMenu:true,
    animation:{enabled:!matchMedia('(prefers-reduced-motion: reduce)').matches,duration:180}
  });
  q('retry').onclick=()=>{
    board.undo();incorrect.remove();incorrect=null;
    last();showLine(rootScore);controls();say('Find the best move.');
  };
  q('restart').onclick=restart;
  q('continue').onclick=()=>{free=true;last();controls();say('Play any legal move against Stockfish.');};
  q('reveal').onclick=()=>submit(null,true);
  q('solutionLine').open=false;
  q('pv').textContent='Analyzing…';
  q('playedLine').replaceChildren();
  q('promote').hidden=true;
  evaluate({cp:0});q('evaluation').lastElementChild.textContent='…';
  say('Find three best moves or finish the game. Click or drag a piece.');
  rootScore=analyze(board.fen());
  rootScore.then(score=>{
    if(active&&!busy){rootScore=score;showLine(score);}
  }).catch(fail);
  controls();
  return ()=>{active=false;ground.destroy();root.replaceChildren();for(const audio of sounds.values())audio.pause();clearTimeout(timeout);worker.terminate();root.classList.remove('playable');};
}

