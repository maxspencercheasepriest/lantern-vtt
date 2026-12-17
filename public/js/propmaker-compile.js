// No-code prop compiler. All author text is escaped; only fixed runtime code executes.
const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const themes = {
  terminal: ['#101710','#b8f5a5','#31563b','monospace'],
  newspaper: ['#f1e6ce','#35291d','#a18b69','Georgia, serif'],
  dossier: ['#e8e4da','#282c32','#8d939a','system-ui'],
  console: ['#101c2b','#bce5ff','#365b78','system-ui']
};
export const templates = {
  terminal: {title:'Access terminal',theme:'terminal',blocks:[{type:'text',label:'SYSTEM ONLINE'},{type:'reveal',label:'Read transmission',value:'Incoming message…'},{type:'counter',label:'Access attempts',value:'0'}]},
  newspaper: {title:'The Evening Gazette',theme:'newspaper',blocks:[{type:'heading',label:'Breaking news'},{type:'text',label:'Write your article here.'}]},
  dossier: {title:'Case file',theme:'dossier',blocks:[{type:'heading',label:'Subject'},{type:'text',label:'Investigation notes'},{type:'reveal',label:'Open attachment',value:'Additional evidence'}]},
  console: {title:'Control panel',theme:'console',blocks:[{type:'counter',label:'Power level',value:'3'},{type:'roll',label:'Diagnostics',value:'1d6'},{type:'chat',label:'Send distress signal',value:'Distress signal transmitted.'}]}
};
export const safeImage = v => /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '';
const colour = (v, fallback) => /^#[0-9a-f]{6}$/i.test(v || '') ? v : fallback;
export function compileProp(draft) {
  let [bg,fg,border,font] = Object.hasOwn(themes,draft.theme) ? themes[draft.theme] : themes.terminal;
  bg=colour(draft.background,bg); fg=colour(draft.foreground,fg); border=colour(draft.accent,border);
  const body = (draft.blocks || []).slice(0,100).map((b,i)=>{
    const label=escape(b.label), value=escape(b.value), key='maker-'+i;
    switch(b.type){
      case 'image': return safeImage(b.value) ? '<figure><img style="max-width:100%;height:auto" src="'+escape(b.value)+'" alt="'+label+'"><figcaption>'+label+'</figcaption></figure>' : '<p>Image not selected</p>';
      case 'keypad': return '<section data-lock="'+key+'" data-code="'+(b.signal ? '' : value)+'" data-signal="'+escape(b.signal || '')+'" data-success="'+escape(b.success || 'Access granted')+'" data-device="'+escape(b.device || '')+'"><b>'+label+'</b><form><input aria-label="Access code" autocomplete="off" type="password" required maxlength="80"><button>Unlock</button></form><output aria-live="polite"></output></section>';
      case 'heading': return '<h2>'+label+'</h2>';
      case 'text': return '<p>'+label+'</p>';
      case 'reveal': return '<details><summary>'+label+'</summary><p>'+value+'</p></details>';
      case 'counter': return '<section data-counter="'+key+'" data-initial="'+escape(Number.isFinite(Number(b.value)) ? Number(b.value) : 0)+'"><b>'+label+'</b> <button data-step="-1">−</button> <output></output> <button data-step="1">+</button></section>';
      case 'roll': case 'chat': case 'signal': return '<section><button data-action="'+b.type+'" data-value="'+value+'" data-label="'+label+'">'+label+'</button> <output></output></section>';
      default: return '';
    }
  }).join('');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(draft.title)+'</title><style>body{background:'+bg+';color:'+fg+';font-family:'+font+';max-width:760px;margin:auto;padding:24px;line-height:1.5}h1{border-bottom:2px solid '+border+';padding-bottom:12px}p{white-space:pre-wrap;overflow-wrap:anywhere}section,details{border:1px solid '+border+';padding:12px;margin:12px 0}button,summary{cursor:pointer}button{background:transparent;color:inherit;border:1px solid '+border+';padding:8px;font:inherit}output{padding:8px}</style></head><body><h1>'+escape(draft.title)+'</h1>'+body+'<script>('+runtime.toString()+')();</script></body></html>';
}
function runtime(){
  const memory = new Map();
  const read = k => {try{return localStorage.getItem(k)}catch{return memory.get(k)??null}};
  const write = (k,v) => {try{localStorage.setItem(k,String(v))}catch{memory.set(k,String(v))}};
  for(const el of document.querySelectorAll('[data-counter]')){
    const k=el.dataset.counter, initial=Number(el.dataset.initial);
    const draw=()=>{const raw=read(k);let n=raw??initial;try{const v=JSON.parse(raw);if(v&&typeof v==='object')n=v.n}catch{}el.querySelector('output').textContent=n};
    draw(); window.addEventListener('storage',e=>{if(e.key===k)draw()});
    el.addEventListener('click',async e=>{
      const step=e.target.dataset.step;if(!step)return;
      if(window.lantern?.update){
        try{const result=await window.lantern.update(k,[{path:'n',add:Number(step)}],JSON.stringify({n:initial}));el.querySelector('output').textContent=result.n}catch{el.querySelector('output').textContent='Update failed'}
      }else{write(k,Number(read(k)??initial)+Number(step));draw()}
    });
  }
  for(const el of document.querySelectorAll('[data-lock]')){
    const k=el.dataset.lock, form=el.querySelector('form'), out=el.querySelector('output');
    const draw=()=>{if(read(k)==='open'){form.hidden=true;out.textContent=el.dataset.success}else{form.hidden=false;out.textContent='Locked'}};
    draw();window.addEventListener('storage',e=>{if(e.key===k)draw()});
    form.onsubmit=async e=>{
      e.preventDefault();
      if(el.dataset.signal){
        // checked by the GM's logic editor on the server: the code isn't in this page at all
        if(!window.lantern){out.textContent='Preview: checked by the logic editor';return}
        try{const j=await window.lantern.signal(el.dataset.signal,{code:form.querySelector('input').value});if(j.reply&&j.reply.unlock){write(k,'open');draw();if(j.reply.text)out.textContent=j.reply.text}else out.textContent=(j.reply&&j.reply.text)||'Access denied'}catch(e){out.textContent=e.message}
        return;
      }
      if(!el.dataset.code||form.querySelector('input').value!==el.dataset.code){out.textContent='Access denied';return}
      try{if(el.dataset.device&&window.lantern)await window.lantern.device(el.dataset.device,'unlocked');write(k,'open');draw()}catch(e){out.textContent=e.message}
    };
  }
  for(const b of document.querySelectorAll('[data-action]'))b.onclick=async()=>{
    const out=b.parentElement.querySelector('output');
    if(!window.lantern){out.textContent='Preview: '+b.dataset.action+' '+b.dataset.value;return}
    try{
      if(b.dataset.action==='signal'){const j=await window.lantern.signal(b.dataset.value);out.textContent=(j.reply&&j.reply.text)||(j.fired?'Done':'Nothing happened');return}
      if(b.dataset.action==='roll')await window.lantern.roll(b.dataset.value,b.dataset.label);else await window.lantern.chat(b.dataset.value);out.textContent='Sent'
    }catch(e){out.textContent=e.message}
  };
}
