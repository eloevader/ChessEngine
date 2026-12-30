// Unlock on a gesture so a timer can sound even when the board is idle.
export function boardEffects(enabled){
 let context;
 function unlock(){
   if(!enabled()||!window.AudioContext)return;
   try{
     context??=new AudioContext();
     if(context.state==='suspended')context.resume().catch(()=>{});
   }catch{}
 }
 for(const event of ['pointerdown','keydown'])window.addEventListener(event,unlock,{capture:true,passive:true});
 return kind=>{
   if(!enabled())return;
   unlock();
   if(!context)return;
   const [start,end,duration,type]={
     success:[530,1120,.19,'sine'],wrong:[230,105,.22,'triangle'],timeout:[840,185,.68,'sine']
   }[kind];
   const t=context.currentTime,osc=context.createOscillator(),gain=context.createGain();
   osc.type=type;
   osc.frequency.setValueAtTime(start,t);
   osc.frequency.exponentialRampToValueAtTime(end,t+duration);
   gain.gain.setValueAtTime(0,t);
   gain.gain.linearRampToValueAtTime(.15,t+.012);
   gain.gain.exponentialRampToValueAtTime(.0001,t+duration);
   osc.connect(gain).connect(context.destination);
   osc.start(t);osc.stop(t+duration);
 };
}

export function premoveSound(enabled){
 const key='premoveClip';
 const input=document.getElementById('clipInput'),status=document.getElementById('clipStatus');
 const reset=document.getElementById('clipReset');
 let audio;
 function select(clip){
   audio?.pause();
   audio=new Audio(clip?.src||'sounds/Move.mp3');
   audio.preload='auto';
   if(!clip){
     audio.volume=.48;
     audio.preservesPitch=false;
     audio.playbackRate=1.45;
   }
   reset.disabled=!clip;
   status.textContent=(clip?.name||'Soft piece tap')+' · Saved in this browser only';
 }
 function play(){
   if(!enabled())return;
   audio.currentTime=0;
   audio.play().catch(()=>{});
 }
 select(JSON.parse(localStorage.getItem(key)||'null'));
 document.getElementById('clipPreview').onclick=play;
 reset.onclick=()=>{localStorage.removeItem(key);select(null);play()};
 input.onchange=async()=>{
   const file=input.files[0];
   if(!file)return;
   input.value='';
   if(file.size>512*1024){status.textContent='Choose a clip under 512 KB.';return}
   input.disabled=reset.disabled=true;
   try{
     const src=await new Promise((resolve,reject)=>{
       const reader=new FileReader();
       reader.onload=()=>resolve(reader.result);reader.onerror=reject;
       reader.readAsDataURL(file);
     });
     const probe=new Audio();
     await new Promise((resolve,reject)=>{
       probe.onloadedmetadata=resolve;probe.onerror=reject;probe.src=src;
     });
     if(!(probe.duration>0&&probe.duration<=2)){status.textContent='Choose a sound up to two seconds long.';return}
     const clip={src,name:file.name};
     localStorage.setItem(key,JSON.stringify(clip));
     select(clip);play();
   }catch{status.textContent='Could not save the clip. Try a short MP3 or WAV file.'}
   finally{input.disabled=false;reset.disabled=!localStorage.getItem(key)}
 };
 return play;
}
