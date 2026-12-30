import {build} from 'esbuild';
import {readFileSync as read,writeFileSync as write,copyFileSync as copy,cpSync,mkdirSync} from 'node:fs';
const pages=process.argv.includes('--pages');
const out=pages?'pages/':'dist/';
mkdirSync(out,{recursive:true});
for(const name of ['index.html','style.css','dashboard.css','chessground.js','chessground.css','Chessground-LICENSE.txt','Chessground-source.tgz','Stockfish-LICENSE.txt','rules.js','book.js','review.js','badges.js','recording-info.js','local-search.js','insights-refresh.js','insights-data.js','move-gif.js','insights.css'])copy((['index.html','style.css','dashboard.css'].includes(name)?'':'../')+name,out+name);
cpSync('../insights-art',out+'insights-art',{recursive:true});
cpSync('../sounds',out+(pages?'insights-sounds':'sounds'),{recursive:true});
for(const ext of ['js','wasm'])copy('node_modules/stockfish/bin/stockfish-19-lite-single.'+ext,out+'stockfish.'+ext);
copy('node_modules/chessops/LICENSE.txt',out+'chessops-license.txt');
copy('node_modules/@noble/hashes/LICENSE',out+'hashes-license.txt');
for(const name of ['app','storage','hash'])await build({entryPoints:[name+'.js'],outfile:out+name+'.js',bundle:true,format:'iife',target:'es2021'});
const src=f=>read('../'+f,'utf8');
for(const name of ['insights','practice','insights-store','history-panel','history-runner']){
 let js=src(name+'.js').replaceAll('chrome.storage','webStorage').replace('chrome.runtime.sendMessage({type:\'HISTORY_CONTROL\',','webHistory({').replace(/if\(sites\?\.includes\('chesscom'\)[^]*?declined\.'\);/,'');
 if(name==='insights')js=js.replace("      const url=link(g,m.ply);",`
      const analyze=el('a','Analyze');
      analyze.href='./#analysis';
      analyze.onclick=()=>{
        sessionStorage.setItem('reviewGame',JSON.stringify({start:g.moves[0].fen,result:g.result,mine:g.mine,ply:m.ply,moves:g.moves.map(v=>[v.lan,v.tag])}));
      };
      meta.append(analyze);
      const url=link(g,m.ply);`);
 if(name==='history-runner')js=js.split('if(globalThis.chrome')[0].replace('if(!signal.aborted)s.error=e.message;',`
    if(!signal.aborted)s.error=e instanceof TypeError||e.message.includes('404')
      ?'Archive unavailable. Check the username or use Import PGN or backup. You can resume the job later.'
      :e.message;`);
 if(name==='practice'){
   js=js.replace('lock();incorrect=row;', "lock();incorrect=row;if(!muted)effect('wrong');")
     .replaceAll('lock();complete=true;', "lock();if(!free&&!muted)effect('success');complete=true;")
     .replace('      chooser.append(button);',`
      if(move)promotionIcon(button,board.turn(),move.promotion.toUpperCase());
      chooser.append(button);
      centerPicker(chooser,root);`).replace("  return ()=>{active=false;",`
  const entry=keyboard(q('training'),ready,text=>{
    const moves=board.moves({verbose:true});
    const match=moves.find(v=>v.lan===text.toLowerCase()||v.san.replace(/[+#]$/,'')===text.replace(/[+#]$/,''));
    if(match){submit(match.lan);return true}
    if(moves.some(v=>v.promotion&&v.from+v.to===text)){choose(text.slice(0,2),text.slice(2));return true}
    return false;
  });
  const picker=q('promote');
  const place=()=>{if(!picker.hidden)centerPicker(picker,root)};
  const promoteKey=e=>{if(!picker.hidden)handlePromotion(e,picker)};
  window.addEventListener('scroll',place,true);
  window.addEventListener('resize',place);
  document.addEventListener('keydown',promoteKey);
  return ()=>{entry.destroy();window.removeEventListener('scroll',place,true);window.removeEventListener('resize',place);document.removeEventListener('keydown',promoteKey);active=false;`);
   await build({stdin:{contents:"import {puzzleEffects} from './effects.js';const effect=puzzleEffects(()=>JSON.parse(localStorage.getItem('boardSettings')||'{}').sounds!==false);import {keyboard,centerPicker,promotionIcon,handlePromotion} from './controls.js';\n"+js,resolveDir:process.cwd()},outfile:out+name+'.js',bundle:true,format:'iife',target:'es2021'});
   continue;
 }
 write(out+name+'.js',js);
}
write(out+'insights-import.js',src('insights-import.js').replace("await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed))","webHash(seed)"));
write(out+'insights-refresh.js',"importScripts('hash.js');\n"+src('insights-refresh.js'));
const menu=read('index.html','utf8').match(/<header>.*?<\/header>/s)[0]
 .replaceAll('href="?','href="./?').replaceAll('href="#','href="./#')
 .replace('href="insights.html"','href="insights.html" class="active" aria-current="page"')
 .replace(/<button id="settings".*?<\/button>/,'<a href="#accounts" aria-label="Player profiles" title="Player profiles">⚙</a>');
write(out+'insights.html',src('insights.html').replace(/\r\n/g,'\n').replace(/<header>.*?(<label class="file-period".*?)<\/nav>.*?<main class="wrap">/s,menu+'<main class="wrap"><div class="importBar">$1</div>').replace('My Insights · Chess Analyzer','My Insights · Chess Insights').replace('Keep Chrome running. You can close this tab.','Keep this page open. You can pause and resume later.').replace('<script src="rules.js">','<script src="hash.js"></script><script src="storage.js"></script><script src="rules.js">').replace('<script src="history-panel.js">','<script src="history-runner.js"></script><script src="history-panel.js">').replace('<form id="filters">','<details><summary>Filter games</summary><form id="filters">').replace('</form>\n<section><div class="row"><h2>Games by classification','</form></details>\n<section><div class="row"><h2>Games by classification').replace('</head>','<link rel="icon" href="insights-art/wN.svg"><link rel="stylesheet" href="dashboard.css"><style>@media(max-width:620px){.wrap{padding:0 12px}header .wrap{padding-block:12px}nav{gap:8px}#filters{grid-template-columns:repeat(2,minmax(0,1fr))}button{min-height:40px}.row>*{max-width:100%}}</style></head>'));
if(pages){
 for(const file of ['app.js','practice.js']){
   write(out+file,read(out+file,'utf8').replaceAll('sounds/','insights-sounds/'));
 }
 write(out+'index.html',read(out+'index.html','utf8').replace('</form></dialog>','<p><a href="./analyzer.html">Open classic Chess Analyzer ↗</a></p></form></dialog>'));
}
console.log('Built web/'+out);
