// Runs in the extension origin only. Recordings and the engine cache are independent.
globalThis.insightStore=(()=>{
  let database;
  function open(){
    return database??=new Promise((resolve,reject)=>{
      const req=indexedDB.open('chess-analyzer-insights',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('games',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function transaction(mode,work){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('games',mode);
      const req=work(tx.objectStore('games'));
      tx.oncomplete=()=>resolve(req?.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  function save(games,restore=false,notify=true){
    return transaction('readwrite',store=>{
      for(const game of games){
        const req=store.get(game.id);
        req.onsuccess=()=>{
          const prev=req.result;
          if(prev && (restore || prev.moves.length>game.moves.length || (prev.deep && !game.deep && prev.version===insightData.version)))return;
          if(prev?.verified && !game.verified){
            if(insightData.player(prev.white).name.toLowerCase()!==insightData.player(game.white).name.toLowerCase())return;
            game.white=prev.white;game.black=prev.black;game.verified=true;
          }
          if(prev){
            if(!game.date)game.date=prev.date;
            if(game.speed==='Other')game.speed=prev.speed;
            if(!game.control)game.control=prev.control;
            if(game.result==='unknown')game.result=prev.result;
            game.savedAt=prev.savedAt;
          }
          store.put(game);
        };
      }
    }).then(()=>notify && chrome.storage.local.set({insightsUpdated:Date.now()}));
  }
  async function replace(previous,game){
    let updated=false;
    await transaction('readwrite',store=>{
      const req=store.get(previous.id);
      req.onsuccess=()=>{
        const old=req.result;
        if(!old || old.version!==previous.version || old.savedAt!==previous.savedAt ||
          old.white!==previous.white || old.black!==previous.black || old.moves.length!==previous.moves.length)return;
        store.put(game);updated=true;
      };
    });
    return updated;
  }
  async function reconcile(id,pgn){
    const old=await transaction('readonly',store=>store.get(id));
    if(!old || old.verified)return;
    let parsed;
    try{parsed=await insightImport.parse(pgn);}catch{return;}
    const {info,plies}=parsed;
    if(plies.length!==old.moves.length || plies.some((p,i)=>p.lan!==old.moves[i].lan))return;
    const same=old.white===info.white && old.black===info.black;
    await replace(old,{...old,white:info.white,black:info.black,result:info.result,
      verified:true,version:same?old.version:0});
  }
  return {save,replace,reconcile,has:id=>transaction('readonly',store=>store.count(id)),all:()=>transaction('readonly',store=>store.getAll())};
})();
