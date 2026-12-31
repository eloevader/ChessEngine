// Classic script for MV3, also imported for side effects by the Vite app.
// All scores are White-relative. Lines are ranked for the side to move.
globalThis.createMoveReview = function createMoveReview(Chess) {
  const value = {p:1,n:3,b:3,r:5,q:9,k:0};
  const cache = new Map();
  const uci = m => m.from + m.to + (m.promotion || '');
  const gain = m => (value[m.captured] || 0) + (m.promotion ? value[m.promotion]-1 : 0);

  // Either side can decline a recapture. Search legal exchanges only,
  // including x-rays and pinned defenders. Bound work on crowded squares.
  function exchange(board, square, captures, budget) {
    let best = 0;
    for (const m of captures) {
      if (m.to !== square || !m.captured || gain(m) <= best) continue;
      if (--budget.left < 0) return 0;
      board.move(m);
      const reply = board.isAttacked(square,board.turn())
        ? exchange(board, square, board.moves({verbose:true}), budget) : 0;
      board.undo();
      best = Math.max(best, gain(m) - reply);
    }
    return best;
  }

  // After acceptance, can the piece we just moved trade for equivalent
  // material elsewhere? A defender may take it back, but that can leave
  // the original capturer hanging (e.g. ...Bxf3 Nxd7 Nxd7 gxf3).
  function counterTrade(board,move,capture,cost) {
    const budget = {left:32};
    return board.moves({square:move.to,verbose:true}).some(reply => {
      if (!reply.captured || reply.to === capture.to || gain(reply) < cost) return false;
      board.move(reply);
      const margin = gain(reply)-cost;
      const safe = !board.isAttacked(reply.to,capture.color) ||
        board.moves({verbose:true}).every(take => {
          if (take.to !== reply.to || !take.captured) return true;
          if (exchange(board,reply.to,[take],budget) <= margin) return budget.left >= 0;
          board.move(take);
          const recovery = exchange(board,capture.to,board.moves({verbose:true}),budget);
          board.undo();
          return budget.left >= 0 && margin+recovery >= gain(take);
        });
      board.undo();
      return safe;
    });
  }

  // If accepting a non-checking offer opens a line to a more valuable
  // piece, the apparent sacrifice may win material immediately. Check
  // this even when Stockfish prefers to decline the offer.
  function opensMaterialWin(board,capture,cost) {
    const side = capture.color === 'w' ? 'b' : 'w';
    const sliders = board.attackers(capture.from,side).filter(from =>
      from !== capture.to && 'brq'.includes(board.get(from).type));
    if (!sliders.length) return false;
    const targets = new Map();
    let balance = 0;
    for (const p of board.board().flat()) {
      if (!p) continue;
      balance += (p.color === side ? 1 : -1)*value[p.type];
      if (p.color === capture.color && value[p.type] > cost)
        targets.set(p.square,board.attackers(p.square,side));
    }
    if (!targets.size) return false;
    board.move(capture);
    const wins = sliders.some(square => board.moves({square,verbose:true}).some(reply => {
      if (!reply.captured || !targets.has(reply.to) || targets.get(reply.to).includes(square)) return false;
      board.move(reply);
      // Balance starts after the played move, including its initial gain.
      // Recovering a prior deficit can still be a genuine sacrifice.
      const safe = balance - gain(capture) + gain(reply) > 0 &&
        !board.isAttacked(reply.to,capture.color);
      board.undo();
      return safe;
    }));
    board.undo();
    return wins;
  }

  function inspect(before, after, played) {
    const key = before+'|'+after+'|'+played;
    if (cache.has(key)) return cache.get(key);
    const start = new Chess(before);
    const legal = start.moves();
    const move = start.move({from:played.slice(0,2),to:played.slice(2,4),promotion:played[4]});
    start.undo();
    const result = {forced:legal.length <= 1, offers:[], initialGain:gain(move), valid:uci(move) === played && move.after === after};
    // SAN comes from chess.js legal moves, so pinned alternatives don't count.
    // Cache the position fact only. The preceding move depends on game history.
    if (move.captured && !move.promotion && !move.isEnPassant() &&
        legal.filter(san => san.includes('x'+move.to)).length === 1) {
      result.soleCaptureTo = move.to;
    }
    if (result.valid && !result.forced) {
      const board = new Chess(after);
      result.obvious = move.captured === 'q' && !board.isAttacked(move.to,board.turn());
      result.check = board.isCheck();
      result.dest = move.to;
      result.before = before;
      result.piece = move.piece;
      result.wasChecked = start.isCheck();
      result.choices = legal.length;
      result.quiet = !move.captured && !result.check && !move.promotion;
      // New attacks, including lines uncovered by the moving piece. A
      // geometric fork alone is insufficient: require a payoff in the PV.
      result.targets = new Set();
      const king = board.findPiece({type:'k',color:board.turn()})[0];
      result.discovery = result.check && board.attackers(king,move.color).some(s=>s!==move.to);
      let knightTargets = 0;
      const checkingSlider = result.check && 'brq'.includes(move.piece) &&
        board.attackers(king,move.color).includes(move.to);
      for (const p of board.board().flat()) {
        if (!p || p.color !== board.turn() || value[p.type] < 3) continue;
        if (move.piece === 'n' && board.attackers(p.square,move.color).includes(move.to)) knightTargets++;
        if (board.attackers(p.square,move.color).some(from =>
            from === move.to || !start.attackers(p.square,move.color).includes(from))) {
          result.targets.add(p.square);
        }
        // A skewer's second target only becomes visible after the king moves.
        if (checkingSlider) {
          const dx = king.charCodeAt(0)-move.to.charCodeAt(0), dy = king[1]-move.to[1];
          const x = p.square.charCodeAt(0)-king.charCodeAt(0), y = p.square[1]-king[1];
          if (dx*y === dy*x && dx*x+dy*y > 0) result.targets.add(p.square);
        }
      }
      result.simpleFork = move.piece === 'n' && !result.discovery &&
        knightTargets + Number(result.check) >= 2;
      const captures = board.moves().filter(san => san.includes('x')).flatMap(san => {
        const target = san.split('x')[1].slice(0,2);
        if (board.get(target)?.type === 'p' || !board.get(target)) return [];
        const capture = board.move(san);
        board.undo();
        return [capture];
      });
      const budget = {left:64};
      // Evaluate each way to take the offer separately. A queen recapture
      // in the PV says nothing about accepting with a cheaper bishop.
      for (const capture of captures) {
        const square = capture.to;
        const loss = exchange(board,square,[capture],budget) - gain(move);
        if (loss < 1 || budget.left < 0) continue;
        let continued = false;
        // A newly created mate threat justifies continuing an old offer.
        // Other continuations need game history, outside the position cache.
        if (square !== move.to && start.isAttacked(square,board.turn())) {
          const prior = new Chess(before.replace(/ [wb] (\S+) \S+ /,' '+board.turn()+' $1 - '));
          const oldLoss = exchange(prior,square,prior.moves({verbose:true}),budget);
          if (budget.left < 0) continue;
          if (oldLoss >= loss) {
            continued = true;
            if (!board.isCheck()) {
              const threat = new Chess(after.replace(/ [wb] (\S+) \S+ /,' '+start.turn()+' $1 - '));
              continued = !threat.moves().some(m => m.endsWith('#') && !legal.includes(m));
            }
            if (continued && start.isCheck()) continue;
          }
        }
        const offer = {square,loss,continued,accept:uci(capture),cost:gain(capture)-gain(move)};
        offer.materialWin = square === move.to && !board.isCheck() &&
          opensMaterialWin(board,capture,offer.cost);
        // A checking fork can simultaneously uncover a second attack
        // on a loose queen. Taking the checking piece then leaves a
        // free queen, without needing a deflection or another sacrifice.
        if (square === move.to && board.isCheck()) {
          const targets = board.findPiece({type:'q',color:capture.color}).filter(target =>
            !board.isAttacked(target,capture.color) && board.attackers(target,move.color).includes(move.to));
          if (targets.length) {
            board.move(capture);
            offer.materialWin = board.moves({verbose:true}).some(reply=>
              reply.captured === 'q' && targets.includes(reply.to) &&
              !board.isAttacked(reply.to,capture.color) &&
              !start.attackers(reply.to,move.color).includes(reply.from));
            board.undo();
          }
        }
        // Test the acceptance even when the principal variation declines.
        // A check on the capture square is stronger evidence than an
        // unrelated check available elsewhere on the board.
        const pawnBreak = move.piece === 'p' && capture.piece === 'p' && !start.isCheck() &&
          move.to[1] === (move.color === 'w' ? '6' : '3');
        const indirect = square !== move.to;
        if (indirect || loss === 1 || pawnBreak) {
          board.move(capture);
          const replies = board.moves();
          // A newly forced mate after acceptance is a tactical payoff,
          // even if the mating move happens to capture material too.
          offer.mateThreat = replies.some(s => s.endsWith('#') && !legal.includes(s));
          if (indirect && !offer.mateThreat && offer.cost >= 3 &&
              counterTrade(board,move,capture,offer.cost)) {
            board.undo();
            continue;
          }
          // Ignoring an old attack can simply gain a tempo. Check the
          // moved piece's legal captures after acceptance, even when the
          // engine line declines. Count recaptures on the new target too.
          if (continued) {
            const tradeBudget = {left:32};
            const winsMaterial = board.moves({square:move.to,verbose:true}).some(reply =>
              reply.captured && reply.to !== square && gain(reply) > offer.cost &&
              exchange(board,reply.to,[reply],tradeBudget) > offer.cost && tradeBudget.left >= 0);
            if (winsMaterial) {
              board.undo();
              continue;
            }
          }
          offer.checkingRecapture = replies.some(s => s.includes('x'+square) && /[+#]$/.test(s));
          // A defender tied to a mating square cannot safely accept an
          // apparent offer. Test each capture separately, including those
          // omitted from the engine's preferred line.
          const mates = indirect && replies.some(s=>s.endsWith('#'))
            ? board.moves({square:move.to,verbose:true}).filter(m=>m.san.endsWith('#')) : [];
          if (pawnBreak) offer.pawnCheck = board.moves({square:move.to}).some(s => /[+#]$/.test(s));
          if (continued && ['q','r'].includes(move.piece) && replies.filter(s=>/[+#]$/.test(s)).length >= 2) {
            offer.newCheck = board.moves({square:move.to}).some(s => /[+#]$/.test(s) && !legal.includes(s));
          }
          board.undo();
          if (mates.some(m=>board.attackers(m.to,capture.color).includes(capture.from))) {
            result.tiedDefender = true;
            continue;
          }
        }
        result.offers.push(offer);
        if (continued) result.counterplay = !!move.captured || move.piece === 'p' || board.isCheck();
      }
      // Exchange loss already includes the played move's gain. Measure
      // the starting balance once, only for positions with a legal offer.
      if (result.offers.length) {
        result.materialLead = 0;
        for (const rank of start.board()) for (const p of rank) {
          if (p) result.materialLead += (p.color === move.color ? 1 : -1)*value[p.type];
        }
        // After the move, can a legal acceptance remove the last piece
        // and leave only kings and pawns? A promoting capture cannot.
        if (move.captured && move.captured !== 'p' &&
            board.board().flat().filter(p=>p && 'nbrq'.includes(p.type)).length === 1) {
          for (const offer of result.offers) {
            if (offer.square === move.to && offer.accept.length === 4) offer.pawnEnding = true;
          }
        }
      }
    }
    if (cache.size >= 512) cache.delete(cache.keys().next().value);
    cache.set(key,result);
    return result;
  }

  // A clearance check that immediately wins a loose queen is a payoff.
  // Verify every evasion, including ways to decline the checking piece.
  function clearsQueen(board,check,target) {
    const prior=board.attackers(target,check.color);
    board.move(check);
    const attackers=board.attackers(target,check.color).filter(s=>s!==check.to && !prior.includes(s));
    const replies=attackers.length ? board.moves({verbose:true}) : [];
    const forced=replies.length>0 && replies.every(reply=>{
      board.move(reply);
      const wins=board.get(target)?.type==='q' && !board.isAttacked(target,reply.color) &&
        attackers.some(square=>board.moves({square,verbose:true}).some(m=>m.to===target && m.captured==='q'));
      board.undo();
      return wins;
    });
    board.undo();
    return forced;
  }

  function queenClearance(info,played,offer) {
    if(offer.clearance!==undefined)return offer.clearance;
    const board=new Chess(info.before);
    const move=board.move(played);
    const queens=board.findPiece({type:'q',color:board.turn()});
    if(info.check){
      board.undo();
      return offer.clearance=queens.some(q=>info.targets.has(q) && clearsQueen(board,move,q));
    }
    // The defender must actually abandon the queen to accept the offer.
    const defended=queens.filter(q=>board.attackers(q,board.turn()).includes(offer.accept.slice(0,2)));
    if(!defended.length)return offer.clearance=false;
    board.move(offer.accept);
    return offer.clearance=defended.some(q=>board.moves({verbose:true}).some(m=>
      m.san.endsWith('+') && clearsQueen(board,m,q)));
  }

  // Follow checks and recaptures through the first quiet position.
  // Only count direct recovery, not a later independent tactical gain.
  function recovered(fen, pv, accept, initialGain, prior) {
    if (!pv?.length || pv[0] !== accept) return false;
    const board = new Chess(fen);
    // Distinguish a free pickup from a combination. If accepting exposes
    // a defended target or a new line, the follow-up was not available
    // as a free capture before the sacrifice.
    if (prior && pv[1] && pv[1].slice(2,4) !== accept.slice(2,4)) {
      const target = pv[1].slice(2,4);
      const victim = board.get(target);
      if (victim?.color === board.turn() &&
          (board.isAttacked(target,victim.color) ||
           !prior.attackers(target,victim.color === 'w' ? 'b' : 'w').includes(pv[1].slice(0,2)))) return false;
    }
    // A checking sacrifice can deflect a defender. Winning material
    // elsewhere is then the point of the offer, even on the very next ply.
    if (board.isCheck() && pv[1]) {
      const target = pv[1].slice(2,4);
      // inspect() already proved a net loss through legal recaptures
      // on this square. A PV that declines the last capture can hide it.
      if (target === accept.slice(2,4)) return false;
      const victim = board.get(target);
      const defenders = board.attackers(target,board.turn());
      if (victim?.color === board.turn() && value[victim.type] >= 3 &&
          defenders.length === 1 && defenders[0] === accept.slice(0,2)) {
        board.move({from:accept.slice(0,2),to:accept.slice(2,4),promotion:accept[4]});
        const exposed = !board.isAttacked(target,victim.color);
        const reply = board.move({from:pv[1].slice(0,2),to:target,promotion:pv[1][4]});
        if (exposed && reply.captured) return false;
        board.undo();
        board.undo();
      }
    }
    let balance = initialGain;
    let lastCapture;
    for (const [i,code] of pv.slice(0,8).entries()) {
      const m = board.move({from:code.slice(0,2),to:code.slice(2,4),promotion:code[4]});
      if (i > 1 && m.captured && lastCapture && m.to !== lastCapture) break;
      if (i > 0 && !m.captured && !m.promotion && !board.isCheck() && !lastCapture) break;
      // A sacrifice to clear a promotion path is still a sacrifice.
      if (i === 1 && m.promotion && !m.captured) return false;
      balance += (i%2 ? 1 : -1)*gain(m);
      if (prior && i === 1 && balance < 0 && board.isCheck()) return false;
      if (i >= 2 && !m.captured && !m.promotion && !board.isCheck()) break;
      lastCapture = m.captured ? m.to : null;
      if (!m.captured && !board.isCheck() && i%2) break;
    }
    return balance >= 0;
  }

  // Measure a connected forcing line, never the opponent's actual mistake.
  // The first move counts once. Picking up the target or taking back on the
  // same square doesn't count as a second idea.
  function continuation(info,fen,after,offer) {
    const pv = after.moves?.slice(0,8);
    if (!pv?.length) return {};
    const mating = after.mate != null && after.mate !== 0;
    const key = [mating,offer?.accept,...pv].join(' ');
    if (info.continuation?.key !== key) {
      info.continuation = {key, evidence:trace(info,fen,pv,offer,mating)};
    }
    return info.continuation.evidence;
  }

  function trace(info,fen,pv,offer,mating) {
    const board = new Chess(fen);
    const targets = new Set(info.targets);
    const ideas = new Set();
    if (offer) ideas.add('offer');
    if (info.discovery) ideas.add('discovered check');
    else if (info.check) ideas.add('check');
    if (targets.size) ideas.add('attack');
    let deferredOffer=false;
    let balance = info.initialGain, steps = 1, last, collected = false, pressure = 0;
    const checkingPieces = new Set(info.check ? [info.piece] : []);
    const accepted = offer && pv[0] === offer.accept;
    const line = [];
    function result(payoff) {
      return {steps, deferredOffer, motifs:ideas.size, payoff, line:line.join(' '),
        coordination:checkingPieces.size >= 3, accepted, pressure};
    }
    for (const [i,code] of pv.entries()) {
      const m = board.move({from:code.slice(0,2),to:code.slice(2,4),promotion:code[4]});
      line.push(m.san);
      balance += (i%2 ? 1 : -1)*gain(m);
      if (!(i%2)) {
        if(last && m.captured && last.to===m.to && gain(m)-gain(last)>=2)deferredOffer=true;
        if (board.isCheck() || m.captured) pressure++;
        if (collected && balance >= 2 && !m.captured && !board.isCheck())
          return result('material gain');
        last = m;
        continue;
      }
      const check = board.isCheck();
      if (check) checkingPieces.add(m.piece);
      if (targets.delete(last.from)) targets.add(last.to);
      const recapture = last.captured && m.captured && last.to === m.to;
      const pickup = m.captured && targets.has(m.to);
      if (pickup || (steps > 1 && m.captured && !recapture && value[m.captured] >= 3))
        collected = true;
      if (board.isCheckmate()) {
        if (!recapture && !pickup) steps++;
        ideas.add('mate');
        const repeatedChecks = info.check && checkingPieces.size === 1 && ideas.size === 2;
        return result(repeatedChecks ? null : 'checkmate');
      }
      if (collected && balance >= 2 && !board.isAttacked(m.to,board.turn()))
        return result('material gain');
      // A sacrifice can remove the defender of a fork square. The two
      // victims may already be attacked by other pieces, so check the new
      // attacker independently of the list of previously attacked squares.
      if (i === 1 && accepted && offer.square === info.dest && offer.loss >= 2 &&
          info.initialGain && !recapture && !pickup && !m.promotion &&
          new Chess(info.before).attackers(m.to,board.turn()).includes(info.dest)) {
        const victims = board.board().flat().filter(p => p && p.color === board.turn() &&
          value[p.type] > value[m.piece] && board.attackers(p.square,m.color).includes(m.to));
        const budget = {left:32};
        if (victims.length >= 2 && board.isAttacked(m.to,m.color) &&
            !exchange(board,m.to,board.moves({verbose:true}),budget) && budget.left >= 0) {
          steps++;
          ideas.add('defender removal');
          ideas.add('double attack');
          return result('a fork on '+m.to+' after removing its defender on '+info.dest);
        }
      }
      // A routine exchange or collecting a forked piece adds no step.
      const fresh = board.board().flat().filter(p=>p && p.color===board.turn() &&
        value[p.type]>=3 && !targets.has(p.square) &&
        board.attackers(p.square,m.color).includes(m.to));
      for (const p of fresh) targets.add(p.square);
      last=m;
      if (!check && !fresh.length && !m.promotion) break;
      if (recapture && check && accepted) ideas.add('forcing recapture');
      if (!recapture && !pickup && (ideas.size || mating)) {
        steps++;
        if (check) ideas.add('check');
        if (fresh.length) ideas.add('attack');
        if (m.promotion) ideas.add('promotion');
        if (check && fresh.length) ideas.add('double attack');
      }
      // A sound accepted offer can lead to sustained checks instead of
      // immediate material recovery. Require a separate non-recapture check.
      if (accepted && steps >= 2 && check && !recapture && i >= 3 && checkingPieces.size >= 2)
        return result('forcing attack after acceptance');
    }
    return result(null);
  }

  // A search starting AFTER a legal acceptance answers a different
  // question from the ranked root search. Never use it to change rank.
  function acceptedProof(info,fen,offer,line,sign) {
    const branch=line.acceptances?.find(p=>p.accept===offer.accept);
    if(!branch || !(branch.depth>=10) || !Array.isArray(branch.moves) ||
       !(branch.mate!=null ? sign*branch.mate>0 : sign*branch.cp>=-30))return;
    const pv=[offer.accept,...branch.moves.slice(0,8)];
    const proof=trace(info,fen,pv,offer,branch.mate!=null);
    if(proof.steps>=2 && proof.payoff)return proof;
    // Track a new counterattack through intervening checks and captures.
    // Credit the eventual capture only if the same attacker collects
    // the target and the combination survives a possible recapture.
    const board=new Chess(fen),sans=[];
    let checks=0,balance=info.initialGain,evading=false;
    const attacks=new Set();
    for(const [i,code] of pv.entries()){
      const m=board.move(code);
      sans.push(m.san);
      balance+=(i%2?1:-1)*gain(m);
      if(!(i%2)){
        evading=board.isCheck();
        continue;
      }
      if(board.isCheck())checks++;
      if(i===1){
        for(const type of ['r','q'])for(const square of board.findPiece({type,color:board.turn()}))
          if(board.attackers(square,m.color).includes(m.to))attacks.add(m.to+square);
      }
      const won=i>=3 && attacks.has(code) && m.captured &&
        balance>(board.isAttacked(m.to,board.turn())?value[m.piece]:0);
      if(i>1 && !evading && !board.isCheck() && !m.captured)attacks.clear();
      const promoted=i>=5 && checks>=2 && m.promotion && balance>=2;
      if(won || promoted)return {...proof,steps:(i+3)/2,motifs:3,accepted:true,
        line:sans.join(' '),payoff:won?'a material gain by counterattack':'promotion after forcing checks'};
    }
  }

  // Approximate same-format equivalents derived from the July 2026
  // ChessGoals comparison tables using their shared Blitz baseline.
  // https://chessgoals.com/rating-comparison/
  const curves = {
    bullet:[[1060,550],[1240,760],[1375,920],[1515,1100],[1735,1385],[2000,1690],[2165,1900],[2300,2110],[2465,2320],[2635,2530],[2970,2915]],
    blitz:[[1090,500],[1290,800],[1425,1000],[1555,1200],[1590,1250],[1755,1500],[1950,1800],[2080,2000],[2210,2200],[2340,2400],[2475,2600]],
    rapid:[[1290,815],[1490,1085],[1615,1255],[1740,1420],[1905,1655],[2080,1870],[2165,1995],[2255,2110],[2355,2215],[2445,2300],[2615,2430]]
  };
  function recognitionRating(raw,site,speed) {
    if(!(raw>0))return 1500;
    const format=String(speed).toLowerCase().replace(/^ultrabullet$/,'bullet');
    if(site!=='lichess' || !Object.hasOwn(curves,format))return raw;
    const points=curves[format];
    for(let i=1;i<points.length;i++){
      const [high,b]=points[i], [low,a]=points[i-1];
      if(raw<=high)return Math.round(a+(b-a)*Math.max(0,raw-low)/(high-low));
    }
    return points.at(-1)[1];
  }

  // Interpolate the six calibration points. Missing ratings use 1500.
  const limits = {
    brilliant:[32,35,38,42,46,49], tactic:[29,32,36,40,45,50], great:[29,32,36,42,52,55]
  };
  function threshold(tag,rating) {
    const scale = limits[tag];
    const x = Math.max(0,Math.min(5,((rating>0 ? rating : 1500)-600)/400));
    const i = Math.min(4,Math.floor(x));
    return scale[i]+(scale[i+1]-scale[i])*(x-i);
  }

  // Estimate how far a player must look to see why the runner-up fails.
  // A refutation on the first reply is easier to spot than a quiet line.
  function alternativeDepth(info,fen,line) {
    const pv = line?.moves?.slice(0,6);
    if (!pv || pv.length<2) return 0;
    const key = pv.join(' ');
    if (info.alt?.key === key) return info.alt.depth;
    const board = new Chess(fen);
    let depth = 0, balance = 0;
    for (const [i,code] of pv.entries()) {
      const m = board.move({from:code.slice(0,2),to:code.slice(2,4),promotion:code[4]});
      balance += (i%2 ? -1 : 1)*gain(m);
      if (i%2) {
        if (board.isCheckmate() || (balance < 0 && !board.isAttacked(m.to,board.turn()))) break;
        depth += board.isCheck() || m.captured ? 4 : 7;
      }
    }
    info.alt = {key,depth:Math.min(20,depth)};
    return info.alt.depth;
  }

  function difficulty(info,offer,proof,gap,defense,materialTactic,lookahead) {
    const separation = Math.min(20,Math.sqrt(Math.max(0,gap)/.15)*20);
    const calculation = Math.min(20, 10*((proof.steps || 1)-1) +
      (proof.coordination ? 10 : proof.accepted || materialTactic ? 8 : 0) +
      (proof.pressure || 0)*5 + lookahead);
    const commitment = offer ? Math.min(15,6+offer.cost+Number(offer.square!==info.dest)*4+
      Math.min(5,offer.loss)) : 0;
    const hidden = info.discovery || info.quiet || proof.coordination || materialTactic ||
      (offer && offer.square!==info.dest) ? 15 : 0;
    const motifs = Math.min(15,Math.max(0,(proof.motifs || 1)-1)*5 +
      (materialTactic || info.tiedDefender || (offer && info.quiet) ? 5 : 0));
    const choices = Math.min(10,Math.max(0,info.choices-2));
    const obvious = info.wasChecked && info.choices<=3 ? 12 : 0;
    const base = separation+calculation+hidden+motifs+choices+(defense ? 5 : 0)-obvious;
    // Great measures the decision itself. A sacrifice is never required
    // and cannot earn a fallback Great just by raising the material score.
    return {
      combination: Math.max(0,Math.round(base+commitment)),
      great: Math.max(0,Math.round(base*100/85))
    };
  }

  // lichess-org/lila modules/tree/src/main/Advice.scala and scalachess
  // core/src/main/scala/eval.scala. Advice uses the signed, unceiled curve.
  const chance = cp => 2/(1+Math.exp(-0.00368208*cp))-1;
  function negativeGrade(before,after,sign) {
    // mate 0 here denotes a checkmate delivered by the mover.
    if (after.mate===0 || before.mate===0) return;
    if (before.mate==null && after.mate==null) {
      const delta=sign*(chance(before.cp)-chance(after.cp));
      return delta>=.3?'blunder':delta>=.2?'mistake':delta>=.1?'inaccuracy':undefined;
    }
    const losingMate=sign*after.mate<0;
    let cushion;
    if (before.mate==null && losingMate) cushion=-sign*before.cp;
    else if (sign*before.mate>0 && (after.mate==null || losingMate))
      cushion=losingMate ? 0 : sign*after.cp;
    else return;
    return cushion>999?'inaccuracy':cushion>700?'mistake':'blunder';
  }

  // Compare consecutive opportunities on this branch, never across games.
  // The two intervening moves must leave both pieces in place. Recheck the
  // capture in each position rather than trusting cached PV coordinates.
  function sameCapture(firstFen,lastFen,first,last,move1,move2) {
    const code=first?.moves?.[0];
    if (!code || code!==last?.moves?.[0] || !firstFen || !lastFen || !move1 || !move2) return;
    const from=code.slice(0,2),to=code.slice(2,4);
    if ([move1,move2].some(m=>[from,to].includes(m.slice(0,2)) || [from,to].includes(m.slice(2,4)))) return;
    try {
      const [a,b]=[firstFen,lastFen].map(fen=>new Chess(fen).move({from,to,promotion:code[4]}));
      if (a.color===b.color && a.piece===b.piece && a.captured===b.captured &&
          value[b.captured]>=3 && !b.promotion) return b.san;
    } catch { /* Stale move or missing position. */ }
  }

  function review({twoBack,previousFen,before,after,positionAfter,serverAfter,fenBefore,fenAfter,played,previousTo,previousCaptureTo,previousBefore,previousPlayed,previousLoss,lines=[],rating:rawRating,site,speed}) {
    if (!before || !after || (before.cp == null && before.mate == null) ||
        (after.cp == null && after.mate == null)) return {tag:'?',loss:0};
    const sign = fenBefore.split(' ')[1] === 'w' ? 1 : -1;
    const rating=recognitionRating(rawRating,site,speed);
    // Rating changes recognition thresholds, never the safety of a move.
    function points(score) {
      if (score.mate != null) return score.mate === 0 ? 1 : Number(sign*score.mate > 0);
      return (1+chance(sign*score.cp))/2;
    }
    // Compare ranked moves at the same depth. A separate search may drift
    // by a fraction of a pawn. Keep its losing-position and mate vetoes.
    const first = lines[0];
    const fullSearch = first?.engine === 'sf19-full';
    const complete = lines.length >= 3 && first?.depth >= 11 &&
      lines.every(line => line.depth === first.depth);
    const confirmed = complete && first.depth >= 12;
    const aligned = first?.moves?.[0] === played && first?.depth >= 12 &&
      first.cp != null && after.cp != null && first.mate == null && after.mate == null &&
      Math.abs(first.cp-after.cp) <= 30 && points(after) >= .38;
    const a = points(before), b = points(aligned ? first : after);
    const loss = Math.max(0,a-b);
    const answer = tag => ({tag,loss});
    const negative=negativeGrade(before,after,sign);
    if (negative) {
      // Scores are still raw. Only the aggregate omits a repeated error.
      // Keep new forced mates and moves that turn a viable fallback into
      // a losing position independent from the missed material gain.
      const earlier=twoBack?.score;
      if (earlier && previousBefore && earlier.cp!=null && previousBefore.cp!=null &&
          before.cp!=null && after.cp!=null && positionAfter?.mate==null &&
          earlier.moves?.[0]!==twoBack.played && previousBefore.moves?.[0]!==previousPlayed &&
          first?.moves?.[0]!==played &&
          negativeGrade(earlier,previousBefore,sign) && negativeGrade(previousBefore,before,-sign)) {
        const prior=points(previousBefore);
        const take=points(earlier)>=.70 && a>=.70 && b>=.35 &&
          (!Number.isFinite(positionAfter?.cp)||points(positionAfter)>=.35) &&
          sameCapture(twoBack.fen,fenBefore,earlier,first,twoBack.played,previousPlayed);
        const exposed=prior<=.30 && b<=.30 && positionAfter?.cp!=null && points(positionAfter)<=.30 &&
          sameCapture(previousFen,fenAfter,previousBefore,positionAfter,previousPlayed,played);
        if (take || exposed) return {...answer('miss'),repeatedOpportunity:true,
          explanation:'Overlooked — '+(take?take+' was still available.':'Your opponent could still play '+exposed+'.')+
            ' The same opportunity was missed on the previous turn.'};
      }
      // All three positions use the current mover's perspective. A miss
      // requires a new win on the immediately preceding ply, then its loss.
      const bestMove=first?.moves?.[0];
      if (bestMove && played && bestMove!==played && loss>=.10 && b<=.56) {
        // Estimated thresholds for this classifier. Require a
        // larger advantage at lower ratings (260/200/140 cp at 600/1500/2400).
        const elo=rating>0 ? rating : 1500;
        const winCp=Math.max(140,Math.min(260,200+(1500-elo)/15));
        const win=(1+chance(winCp))/2;
        // The app may have only the prior expected-point loss.
        const prior=previousBefore && (Number.isFinite(previousBefore.cp) || Number.isFinite(previousBefore.mate))
          ? points(previousBefore) : Number.isFinite(previousLoss) ? a-previousLoss : undefined;
        const opponentBest=previousBefore?.moves?.[0];
        const contradicted=[positionAfter,serverAfter].some(score=>
          score && (score.cp!=null || score.mate!=null) && points(score)>.56);
        if (prior!=null && prior<=.60 && a-prior>=.10 && a>=win && points(first)>=win &&
            !(opponentBest && opponentBest===previousPlayed) && !contradicted) {
          let san;
          try {
            san=new Chess(fenBefore).move({from:bestMove.slice(0,2),to:bestMove.slice(2,4),promotion:bestMove[4]}).san;
          } catch { /* A stale or illegal PV cannot establish a missed win. */ }
          if (san) return {...answer('miss'),explanation:'Overlooked — '+san+
            (first.mate!=null ? ' forced checkmate' : ' gave you a winning position')+
            ' after your opponent’s last move.'};
        }
      }
      return answer(negative);
    }

    const best = first?.moves?.[0] ? first.moves[0] === played : loss <= .003;
    const normal = answer(best && loss <= .02 ? 'best' : 'good');
    if (!played || before.mate === 0 || b < .38 || (after.mate != null && after.mate*sign < 0)) return normal;
    // A short root search can miss a forced loss. Independently scored
    // positions can veto a special award without changing the line ranking.
    if ((positionAfter && points(positionAfter) < .38) || (serverAfter && points(serverAfter) < .38)) return normal;
    const alternative = lines.find(l => l.moves?.[0] && l.moves[0] !== played);
    const other = alternative ? points(alternative) : null;
    const top = first ? points(first) : a;
    // Expected points flatten in won positions. A large loss of the
    // engine advantage can look tiny on that scale. Compare like scores
    // only, never mate distances or centipawns from different engines.
    const reference = first ?? before;
    const largeDrop = score => reference.mate == null && score?.mate == null &&
      reference.cp != null && score?.cp != null && reference.engine === score.engine &&
      sign * (reference.cp - score.cp) >= 300;
    // A quick preview after the move cannot overrule a deeper ranked
    // line. The independent search starts one ply further into the game.
    const comparable = positionAfter?.engine && positionAfter.depth >= reference.depth - 1;
    const lostAdvantage = largeDrop(after) || (comparable && largeDrop(positionAfter));
    const rank = lines.findIndex(line => line.moves?.[0] === played);
    // A short MultiPV search may omit a sound alternative. It can only
    // qualify for Tactic, with independent, comparable evidence for both
    // the actual position and the hypothetical acceptance.
    const outside=rank<0 && first?.testedMove===played && first.depth>=9 &&
      positionAfter?.depth>=Math.max(10,first.depth-2) && first.engine===positionAfter.engine &&
      first.cp!=null && positionAfter.cp!=null && sign*(first.cp-positionAfter.cp)<=80;
    const candidate=outside?first:lines[rank];
    if ((!outside && rank < 0) || rank > 2 || lostAdvantage || largeDrop(candidate) ||
        (before.mate != null && (before.mate*sign < 0 || after.mate == null))) return normal;
    const drop = Math.max(loss,top-b,top-points(outside?positionAfter:candidate));
    if (!Number.isFinite(drop) || drop > .03) return normal;
    const premium = rank === 0 && drop <= .01 && (first.depth == null || first.depth >= 9);
    const gap = other == null ? 0 : Math.min(top,b)-other;
    const winning = .68;
    const losing = 1-winning;
    const outcomeChange = (from,to) =>
      (from <= losing && to >= .45) || (from <= .55 && to >= winning);
    // A lone continuation preserving an edge over a forced draw can be
    // critical even when the raw gap is small. Require multiple alternatives
    // and a completed search rather than a shallow preview.
    const onlyEdge = lines.length >= 3 && (first?.depth ?? lines[1]?.depth) >= 14 &&
      b >= .57 && other >= .49 && other <= .51 &&
      lines.slice(1).every(line => points(line) <= .51);
    // In balanced positions a smaller gap can be decisive. Require three
    // ranked lines and a completed iteration before using the tighter gap.
    const narrowChoice = lines.length >= 3 && first?.depth >= (fullSearch ? 12 : 14) && b >= .42 && other < .64 &&
      previousCaptureTo !== played.slice(2,4) &&
      gap >= .055 && lines.slice(1).every(l=>points(l) <= other) &&
      (!positionAfter || points(positionAfter) >= Math.max(.42,other+.025));
    // Around equality, require agreement across the completed lines and
    // the independent search before crediting a smaller margin.
    const precise = confirmed &&
      previousCaptureTo !== played.slice(2,4) && b >= .40 && b <= .72 && other < .64 &&
      gap >= .05 && points(lines[2]) <= other &&
      positionAfter && points(positionAfter) >= Math.max(.40,other+.02);
    const critical = best && other != null && other < winning &&
      (onlyEdge || narrowChoice || precise || gap >= .12 || (gap >= .10 && outcomeChange(other,Math.min(top,b))));
    try {
      const info = inspect(fenBefore,fenAfter,played);
      if (!info.valid || info.forced) return normal;
      const minimum = 2;
      const recapture = previousCaptureTo && previousCaptureTo === info.soleCaptureTo;
      if (info.obvious || (recapture && !info.offers.length)) return normal;
      const direct = played.slice(2,4);
      let materialTactic = false;
      // When several pieces can accept the same offer, trace the actual
      // engine reply first. Keep the cached ordering intact for other PVs.
      const reply = info.offers.find(o => o.square === direct && o.accept === after.moves?.[0]);
      const offers = reply && info.offers[0] !== reply
        ? [reply,...info.offers.filter(o => o !== reply)] : info.offers;
      let accepted;
      const sacrifice = offers.find(offer => {
        const directOffer = offer.square === direct;
        // Trading down with a rook or more to spare is routine when
        // another line also wins clearly.
        const remaining = info.materialLead - offer.loss;
        if ((remaining >= value.r || (offer.pawnEnding && remaining >= 2)) &&
            (other ?? a) >= .80) return false;
        // While already a rook ahead, one decisive alternative suffices
        // for an inherited threat. For a fresh offer require two distinct
        // winning alternatives, even if taking the offered piece loses to mate.
        if (info.materialLead >= value.r && other >= .90 &&
            (offer.continued || lines.some(l=>l.moves?.[0] && l.moves[0]!==played &&
              l.moves[0]!==alternative.moves[0] && points(l)>=.90))) return false;
        // Immediate material recovery is not a genuine piece sacrifice.
        if (offer.materialWin) {
          materialTactic = true;
          return false;
        }
        // The previous mover can create a fresh threat even when the
        // offered piece stays still. Never credit an unrelated old attack.
        const branch=candidate.testedMove===played && acceptedProof(info,fenAfter,offer,candidate,sign);
        const forcing = branch || offer.mateThreat || (offer.checkingRecapture && offer.cost >= 2) ||
          (offer.newCheck && b >= .5 && offer.loss >= 2);
        const counter = confirmed && best && info.counterplay && offer.loss >= 2 && b >= .47;
        if (offer.continued && !forcing && (offer.accept.slice(0,2) !== previousTo ||
            (!counter && (b < .5 || (!info.counterplay && !(best && gap >= .07)))))) return false;
        const breakthrough = offer.accept.slice(0,2) === previousTo && b >= winning &&
          offer.cost >= 2 && (offer.pawnCheck || offer.mateThreat);
        const realOffer = offer.cost >= 2 && (forcing || (directOffer && lines.length >= 3 && best &&
          (b >= .5 || (confirmed && b >= .45 && gap >= .10))));
        if (b < .40 || (offer.loss < minimum && !breakthrough && !realOffer)) return false;
        const tactical = confirmed && directOffer && offer.cost >= 2 && after.moves?.[0] === offer.accept;
        if(recovered(fenAfter,after.moves,offer.accept,info.initialGain,tactical && new Chess(fenBefore)))return false;
        accepted=branch;
        return true;
      });
      if(outside && !accepted)return normal;
      // A recapture that spends another exchange or piece is not routine.
      if (recapture && (!sacrifice || sacrifice.loss < 2 || sacrifice.continued)) return normal;
      // An ordinary knight fork is never a special award, even if the
      // alternatives lose. A genuine sacrifice or discovered check differs.
      if (info.simpleFork && !materialTactic &&
          (!sacrifice || (after.moves?.[0]===sacrifice.accept &&
            info.targets.has(after.moves?.[1]?.slice(2,4))))) return normal;
      const meaningfulEdge = other != null && other < winning && gap >= .07;
      // A sound sacrifice can secure a clear edge even when the runner-up
      // retains a slight advantage. Only trust a completed, deeper search.
      // A short forced mate can be decisive even where the sigmoid has
      // flattened out. A second similarly fast mate is still routine.
      const mateDistance = first.mate * sign;
      const fasterMate = sacrifice && confirmed && mateDistance > 1 && mateDistance <= 5 &&
        after.mate * sign > 0 && alternative && lines.slice(1).every(line =>
          line.mate == null ? line.cp != null : line.mate * sign >= mateDistance+2 || line.mate * sign < 0);
      const sacrificeEdge = confirmed && other != null && (
        (other < .76 && gap >= .025) || (other < .86 && gap >= .06) ||
        (other < winning && gap >= .015 && sacrifice?.loss >= 2 &&
          top-points(lines[2]) >= .07 && positionAfter && points(positionAfter) >= other));
      const clearance = premium && sacrifice && sacrifice.square===direct &&
        (info.check || (recapture && complete && gap>=.015 && other<winning &&
          positionAfter && points(positionAfter)>=Math.max(.5,other))) &&
        queenClearance(info,played,sacrifice);
      const payoff = clearance && info.check;
      const decisiveOffer = sacrifice && !sacrifice.pawnEnding && premium && !payoff &&
        (critical || meaningfulEdge || sacrificeEdge || fasterMate || clearance ||
          (accepted && confirmed && !sacrifice.continued && sacrifice.loss>=2 && gap>=.04));
      const onlyDefense = info.tiedDefender && b >= .40 && other != null && other <= losing && gap >= .10;
      const greatCandidate = premium && (critical || onlyDefense ||
        (materialTactic && b >= .5 && meaningfulEdge));
      if (!sacrifice && !greatCandidate && !info.check && !info.targets.size && !after.mate) return normal;
      const proof = accepted || continuation(info,fenAfter,after,sacrifice);
      const lookahead = greatCandidate || decisiveOffer
        ? alternativeDepth(info,fenBefore,alternative) : 0;
      const evidence = clearance && !payoff ? {...proof,coordination:true} : proof;
      const scores = difficulty(info,sacrifice,evidence,gap,other != null && other <= losing && b < winning,materialTactic,lookahead);
      const scoreFor = tag => tag==='great' ? scores.great : scores.combination;
      const qualifies = tag => scoreFor(tag) >= threshold(tag,rating);
      function award(tag,reason) {
        const score = scoreFor(tag);
        const minimum = threshold(tag,rating);
        const explanation = reason+(outside?' · Independently evaluated alternative':' · Engine #'+(rank+1))+
          (proof.line ? (accepted?' · If accepted, ':' · Line ')+proof.line : '');
        return {...answer(tag),difficulty:score,rank:outside?undefined:rank+1,threshold:minimum,explanation};
      }
      const edge = Math.round(gap*100)+' percentage points over the next choice';
      if (decisiveOffer && qualifies('brilliant'))
        return award('brilliant',clearance ? 'Accepting the offer abandons the queen to a clearance check' : 'Piece offered on '+sacrifice.square+
          (fasterMate ? ' to force mate in '+mateDistance : ' with '+edge));
      if (!payoff && (sacrifice || proof.deferredOffer) && !sacrifice?.pawnEnding && proof.steps >= 2 && proof.payoff && qualifies('tactic'))
        return award('tactic',proof.steps+' linked moves leading to '+proof.payoff);
      // Great has independent requirements. No category is a consolation
      // prize for a low difficulty score or an incomplete combination.
      const routineTakeback = previousCaptureTo === direct && !lookahead && !proof.payoff;
      if (greatCandidate && !routineTakeback && qualifies('great'))
        return award('great','Critical choice with '+edge);
    } catch {
      // Unsupported variant, invalid replay or stale PV: no special award.
    }
    return normal;
  }
  // Probe only plausible piece offers in strong ranked lines. Store the
  // evidence on this move's line so a different branch cannot inherit it.
  function pendingOffers(move,score){
    if(!move?.lan || !move.after || !score?.lines?.length)return [];
    const ranked=score.lines.slice(0,3).find(l=>l.moves?.[0]===move.lan);
    const line=ranked || score.lines[0];
    if(!(line.depth>=9) || (line.acceptances && (line.testedMove||line.moves[0])===move.lan))return [];
    const sign=move.before.split(' ')[1]==='w'?1:-1;
    const points=l=>l.mate!=null?Number(l.mate*sign>0):(1+chance(l.cp*sign))/2;
    if(points(line)<.38 || points(score.lines[0])-points(line)>.03 ||
       (score.lines[0].cp-line.cp)*sign>=300)return [];
    const info=inspect(move.before,move.after,move.lan);
    if(!info.valid || info.forced || info.obvious || (!ranked && (!info.quiet || score.lines.length<3)))return [];
    return info.offers.filter(o=>!o.materialWin && !o.pawnEnding && o.loss>=2 &&
      o.cost>=2 && info.materialLead-o.loss<5);
  }
  review.needsOfferSearch=(move,score)=>pendingOffers(move,score).length>0;
  review.verifyOffers=async (move,score,search)=>{
    const candidates=pendingOffers(move,score);
    if(!candidates.length)return score;
    const line=score.lines.find(l=>l.moves?.[0]===move.lan) || score.lines[0];
    const acceptances=[];
    for(const {accept} of candidates.slice(0,3)){
      const fen=new Chess(move.after).move(accept).after;
      const result=await search(fen);
      if(!result?.moves?.length)continue;
      const {depth,cp,mate,moves}=result;
      acceptances.push({accept,depth,cp,mate,moves:moves.slice(0,8)});
    }
    if(!acceptances.length)return score;
    return {...score,lines:score.lines.map(l=>l===line?{...l,acceptances,testedMove:move.lan}:l)};
  };
  // Budget a longer first search only for a verified deflection. The
  // engine must still independently rank the actual move first.
  review.needsClearanceSearch=(move,previous)=>{
    if(!previous?.captured || previous.to!==move?.to || move.captured!=='p' ||
       !'nbrq'.includes(move.piece) || /[+#]/.test(move.san) || !move.lan)return false;
    try{
      const info=inspect(move.before,move.after,move.lan);
      return info.soleCaptureTo===move.to && info.offers.some(offer=>
        offer.square===move.to && offer.loss>=2 && queenClearance(info,move.lan,offer));
    }catch{return false;}
  };
  return review;
};
