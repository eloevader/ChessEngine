// GIF89a with a shared palette sampled from the two static frames.
// Reset the LZW dictionary before the code width grows beyond nine bits.
async function saveMoveGif(before,after,routes,lan){
  const size=480,cell=size/8;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const wood=new Image();
  wood.src='insights-art/wood4.jpg';
  const badge=after.querySelector('i');
  const glyph=new Image();
  const svg=badge.querySelector('svg').cloneNode(true);
  svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
  svg.setAttribute('width','32');
  svg.setAttribute('height','32');
  svg.setAttribute('fill','white');
  glyph.src='data:image/svg+xml,'+encodeURIComponent(svg.outerHTML);
  const squares=[...before.children];
  const xy=i=>[(i%8)*cell,Math.floor(i/8)*cell];
  const paths=routes.map(pair=>pair.map(key=>squares.findIndex(s=>s.dataset.square===key)));
  await Promise.all([wood,glyph,...before.querySelectorAll('img'),...after.querySelectorAll('img')].map(img=>img.decode()));
  function frame(t){
    ctx.drawImage(wood,0,0,size,size);
    const tiles=t===1?[...after.children]:squares;
    tiles.forEach((tile,i)=>{
      const [x,y]=xy(i);
      if(tile.classList.contains('pick')){
        ctx.fillStyle='#fced3380';
        ctx.fillRect(x,y,cell,cell);
      }
      const piece=tile.querySelector('img');
      if(piece && (t===1 || !paths.some(([from])=>from===i)))ctx.drawImage(piece,x,y,cell,cell);
    });
    for(const [from,to] of paths){
      const [x,y]=xy(from),[u,v]=xy(to);
      if(t<1)ctx.drawImage(squares[from].querySelector('img'),x+(u-x)*t,y+(v-y)*t,cell,cell);
      else if(to===paths[0][1]){
        ctx.fillStyle=badge.style.getPropertyValue('--grade');
        ctx.beginPath();ctx.arc(u+47,v+13,12,0,2*Math.PI);ctx.fill();
        ctx.drawImage(glyph,u+39,v+5,16,16);
      }
    }
    const data=ctx.getImageData(0,0,size,size).data;
    const pixels=new Uint16Array(size*size);
    for(let i=0,j=0;i<data.length;i+=4,j++)pixels[j]=(data[i]>>3)<<10|(data[i+1]>>3)<<5|data[i+2]>>3;
    return pixels;
  }
  const start=frame(0),end=frame(1),freq=new Uint32Array(32768);
  for(const pixels of [start,end])for(const color of pixels)freq[color]++;
  const palette=Array.from(freq.keys()).sort((a,b)=>freq[b]-freq[a]).slice(0,256);
  const rgb=c=>[c>>10,(c>>5)&31,c&31];
  const lookup=new Int16Array(32768).fill(-1);
  palette.forEach((c,i)=>lookup[c]=i);
  function index(c){
    if(lookup[c]>=0)return lookup[c];
    const [r,g,b]=rgb(c);
    let best=Infinity;
    palette.forEach((p,i)=>{
      const d=(r-(p>>10))**2+(g-((p>>5)&31))**2+(b-(p&31))**2;
      if(d<best){best=d;lookup[c]=i;}
    });
    return lookup[c];
  }
  const word=n=>[n&255,n>>8];
  const text=s=>Array.from(s,ch=>ch.charCodeAt(0));
  const bytes=[...text('GIF89a'),...word(size),...word(size),247,0,0,
    ...palette.flatMap(c=>rgb(c).map(v=>Math.round(v*255/31))),
    33,255,11,...text('NETSCAPE2.0'),3,1,0,0,0];
  function add(pixels,delay){
    bytes.push(33,249,4,4,...word(delay),0,0,44,0,0,0,0,...word(size),...word(size),0,8);
    const dict=new Map(),stream=[];
    let bits=0,n=0;
    function emit(code){
      bits|=code<<n;n+=9;
      while(n>=8){stream.push(bits&255);bits>>>=8;n-=8;}
    }
    emit(256);
    let prefix=index(pixels[0]);
    for(let i=1;i<pixels.length;i++){
      const color=index(pixels[i]),key=prefix*256+color;
      const known=dict.get(key);
      if(known!==undefined){prefix=known;continue;}
      emit(prefix);
      if(dict.size>=250){emit(256);dict.clear();}
      else dict.set(key,258+dict.size);
      prefix=color;
    }
    emit(prefix);emit(257);
    if(n)stream.push(bits&255);
    for(let i=0;i<stream.length;i+=255)bytes.push(Math.min(255,stream.length-i),...stream.slice(i,i+255));
    bytes.push(0);
  }
  add(start,120);
  for(let i=1;i<8;i++)add(frame(i/8),5);
  add(end,220);
  bytes.push(59);
  const blob=new Blob([new Uint8Array(bytes)],{type:'image/gif'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='move-'+lan+'.gif';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  return blob;
}
