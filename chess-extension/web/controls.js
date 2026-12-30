// Keyboard entry is scoped to the active, playable board.
export function keyboard(host,enabled,submit){
 const form=document.createElement('form');
 form.className='notation';
 form.innerHTML='<input aria-label="Enter move" placeholder="Type e4, Nf3 or e2e4" maxlength="12" autocomplete="off" autocapitalize="off" spellcheck="false"><button>Move</button><small role="status"></small>';
 const input=form.firstChild,status=form.lastChild;
 host.append(form);
 form.onsubmit=e=>{
   e.preventDefault();
   if(!enabled()||!submit(input.value.trim().replaceAll('0','O'))){
     status.textContent='Check the move';input.select();return;
   }
   status.textContent='';input.value='';input.blur();
 };
 input.oninput=()=>status.textContent='';
 const key=e=>{
   if(e.ctrlKey||e.altKey||e.metaKey||!enabled()||form.hidden)return;
   if(e.target===input&&e.key==='Escape'){input.value='';input.blur();status.textContent='';e.stopPropagation();return}
   if(e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]:not(:has(.notation))'))return;
   if(/^[a-hknoqr0]$/i.test(e.key)){e.preventDefault();input.focus({preventScroll:true});input.value=e.key;status.textContent=''}
 };
 document.addEventListener('keydown',key,true);
 return {form,destroy(){document.removeEventListener('keydown',key,true);form.remove()}};
}
export function promotionIcon(button,color,key){
 const name=({Q:'Queen',R:'Rook',B:'Bishop',N:'Knight'})[key];
 button.setAttribute('aria-label',name);button.title=name+' ('+key+')';
 button.dataset.key=key;
 const image=new Image();image.src='insights-art/'+color[0]+key+'.svg';image.alt=name;
 button.replaceChildren(image);
}
export function centerPicker(panel,board){
 const rect=board.getBoundingClientRect();
 panel.style.left=rect.left+rect.width/2+'px';
 panel.style.top=Math.max(panel.offsetHeight/2,Math.min(innerHeight-panel.offsetHeight/2,rect.top+rect.height/2))+'px';
}
export function handlePromotion(e,chooser){
 if(e.ctrlKey||e.altKey||e.metaKey)return;
 const key=e.key.toUpperCase();
 if(!['Q','R','B','N'].includes(key))return;
 const button=chooser.querySelector('[data-key="'+key+'"]');
 if(button){e.preventDefault();e.stopPropagation();button.click()}
}

