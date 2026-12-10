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
export function compileProp(draft) {
  const [bg,fg,border,font] = themes[draft.theme] || themes.terminal;
  const body = (draft.blocks || []).slice(0,100).map((b,i)=>{
    const label=escape(b.label), value=escape(b.value), key='maker-'+i;
    switch(b.type){
      case 'heading': return '<h2>'+label+'</h2>';
      case 'text': return '<p>'+label+'</p>';
      case 'reveal': return '<details><summary>'+label+'</summary><p>'+value+'</p></details>';
      case 'counter': return '<section data-counter="'+key+'" data-initial="'+escape(Number.isFinite(Number(b.value)) ? Number(b.value) : 0)+'"><b>'+label+'</b> <button data-step="-1">−</button> <output></output> <button data-step="1">+</button></section>';
      case 'roll': case 'chat': return '<section><button data-action="'+b.type+'" data-value="'+value+'" data-label="'+label+'">'+label+'</button> <output></output></section>';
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
    const draw=()=>{el.querySelector('output').textContent=read(k)??initial};
    draw(); window.addEventListener('storage',e=>{if(e.key===k)draw()});
    el.addEventListener('click',async e=>{
      const step=e.target.dataset.step;if(!step)return;
      if(window.lantern?.update){
        try{const result=await window.lantern.update(k,[{path:'n',add:Number(step)}],JSON.stringify({n:initial}));el.querySelector('output').textContent=result.n}catch{el.querySelector('output').textContent='Update failed'}
      }else{write(k,Number(read(k)??initial)+Number(step));draw()}
    });
    // Shared counters are JSON objects when running inside Lantern.
    const sharedDraw=()=>{try{const v=JSON.parse(read(k));if(v&&typeof v==='object')el.querySelector('output').textContent=v.n}catch{}};
    sharedDraw();window.addEventListener('storage',sharedDraw);
  }
  for(const b of document.querySelectorAll('[data-action]'))b.onclick=async()=>{
    const out=b.parentElement.querySelector('output');
    if(!window.lantern){out.textContent='Preview: '+b.dataset.action+' '+b.dataset.value;return}
    try{if(b.dataset.action==='roll')await window.lantern.roll(b.dataset.value,b.dataset.label);else await window.lantern.chat(b.dataset.value);out.textContent='Sent'}catch(e){out.textContent=e.message}
  };
}
