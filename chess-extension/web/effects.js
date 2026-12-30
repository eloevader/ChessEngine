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
     premove:[920,290,.067,'triangle'],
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
