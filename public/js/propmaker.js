import {esc, openWindow, toast} from './util.js';
import {compileProp, templates, themes, safeImage} from './propmaker-compile.js';
const types=['heading','text','reveal','counter','roll','chat','image','keypad','signal'];
export function openPropMaker(save){
  const w=openWindow('prop-maker',{title:'Prop maker',width:Math.min(1100,innerWidth-30),height:Math.min(800,innerHeight-40)});
  if(w.existed)return;
  let draft={title:'Untitled prop',theme:'terminal',blocks:[]};
  const clone=x=>JSON.parse(JSON.stringify(x));
  w.body.innerHTML='<div style="display:flex;flex-wrap:wrap;gap:12px;padding:12px;height:100%;box-sizing:border-box;overflow:auto"><div style="flex:1 1 300px;min-width:0"><div class="pm-controls"></div><div class="pm-blocks"></div></div><div style="flex:1 1 300px;min-width:0"><b>Interactive preview</b><iframe title="Prop preview" sandbox="allow-scripts" style="width:100%;height:480px;border:1px solid #888"></iframe></div></div>';
  const controls=w.body.querySelector('.pm-controls'), blocks=w.body.querySelector('.pm-blocks'), frame=w.body.querySelector('iframe');
  function preview(){frame.srcdoc=compileProp(draft)}
  function render(){
    controls.innerHTML='<label>Template <select data-template><option value="">Choose…</option>'+Object.keys(templates).map(t=>'<option>'+t+'</option>').join('')+'</select></label><p><label>Title <input data-title maxlength="80" value="'+esc(draft.title)+'"></label></p><p><label>Theme <select data-theme>'+Object.keys(themes).map(t=>'<option '+(t===draft.theme?'selected':'')+'>'+t+'</option>').join('')+'</select></label></p><p><select data-type>'+types.map(t=>'<option>'+t+'</option>').join('')+'</select> <button class="btn" data-add>Add block</button></p><p><button class="btn primary" data-save>Save to library</button> <button class="btn" data-export>Export HTML</button> <button class="btn" data-project>Export project</button> <label>Import project <input type="file" accept=".json" data-import></label></p>';
    const colours=document.createElement('p');
    for(const [key,label,index] of [['background','Background',0],['foreground','Text',1],['accent','Accent',2]]){
      const l=document.createElement('label');l.textContent=label+' ';const input=document.createElement('input');input.type='color';input.value=draft[key]||themes[draft.theme][index];input.oninput=()=>{draft[key]=input.value;preview()};l.append(input);colours.append(l);
    }
    const reset=document.createElement('button');reset.textContent='Reset colours';reset.onclick=()=>{delete draft.background;delete draft.foreground;delete draft.accent;render()};colours.append(reset);controls.append(colours);
    controls.querySelector('[data-template]').onchange=e=>{if(e.target.value&&(!draft.blocks.length||confirm('Replace the current design?'))){draft=clone(templates[e.target.value]);render()}};
    controls.querySelector('[data-title]').oninput=e=>{draft.title=e.target.value;preview()};
    controls.querySelector('[data-theme]').onchange=e=>{draft.theme=e.target.value;render()};
    controls.querySelector('[data-add]').onclick=()=>{if(draft.blocks.length>=100)return toast('Maximum 100 blocks',true);draft.blocks.push({type:controls.querySelector('[data-type]').value,label:'New block',value:''});render()};
    const download=(data,name,type)=>{const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
    const filename=()=>draft.title.replace(/[^a-z0-9]+/gi,'-').slice(0,60)||'prop';
    controls.querySelector('[data-save]').onclick=()=>{if(!draft.title.trim())return toast('Enter a title',true);save([new File([compileProp(draft)],filename()+'.html',{type:'text/html'})])};
    controls.querySelector('[data-export]').onclick=()=>download(compileProp(draft),filename()+'.html','text/html');
    controls.querySelector('[data-project]').onclick=()=>download(JSON.stringify(draft,null,2),filename()+'.json','application/json');
    controls.querySelector('[data-import]').onchange=async e=>{try{const f=e.target.files[0];if(!f||f.size>12000000)throw Error('Project too large or missing');const d=JSON.parse(await f.text());if(!d||typeof d.title!=='string'||!Object.hasOwn(themes,d.theme)||!Array.isArray(d.blocks)||d.blocks.length>100||!d.blocks.every(b=>b&&types.includes(b.type)&&typeof b.label==='string'&&typeof b.value==='string'&&(b.type!=='image'||!b.value||safeImage(b.value))))throw Error('Invalid project');if(draft.blocks.length&&!confirm('Replace the current design?'))return;draft=d;render()}catch(e){toast(e.message,true)}};
    blocks.innerHTML=draft.blocks.map((b,i)=>'<section data-index="'+i+'" style="border:1px solid #888;padding:10px;margin:8px 0"><b>'+esc(b.type)+'</b> <button class="b" data-move="-1">↑</button> <button class="b" data-move="1">↓</button> <button class="b" data-remove>Remove</button><p><textarea data-field="label" rows="2" style="width:100%" aria-label="Label or text">'+esc(b.label)+'</textarea></p>'+(['heading','text','image'].includes(b.type)?'':'<label>'+({reveal:'Revealed text',counter:'Initial number',roll:'Dice expression',chat:'Chat message',keypad:'Access code',signal:'Signal name (for the logic editor’s Prop signal)'}[b.type])+'<textarea data-field="value" rows="2" style="width:100%">'+esc(b.value)+'</textarea></label>')+'</section>').join('');
    for(const el of blocks.querySelectorAll('[data-index]')){
      const i=Number(el.dataset.index);
      const block=draft.blocks[i];
      if(block.type==='image'){
        const file=document.createElement('input');file.type='file';file.accept='image/png,image/jpeg,image/webp,image/gif';file.onchange=()=>{const f=file.files[0];if(!f)return;if(f.size>2000000)return toast('Image must be under 2 MB',true);const r=new FileReader();r.onload=()=>{if(!safeImage(r.result))return toast('Unsupported image',true);block.value=r.result;preview()};r.readAsDataURL(f)};el.append(file);
      }
      if(block.type==='keypad')for(const [key,label] of [['success','Success message'],['device','Optional map device ID to unlock'],['signal','Or let the logic editor check the code: signal name (the code above is then left out of the page)']]){
        const l=document.createElement('label');l.style.display='block';l.textContent=label+' ';const input=document.createElement('input');input.value=block[key]||'';input.oninput=()=>{block[key]=input.value;preview()};l.append(input);el.append(l);
      }
      el.draggable=true;el.ondragstart=e=>{if(e.target!==el)return;e.dataTransfer.setData('text/plain',String(i));e.dataTransfer.effectAllowed='move'};el.ondragover=e=>e.preventDefault();el.ondrop=e=>{e.preventDefault();const raw=e.dataTransfer.getData('text/plain');if(!/^\d+$/.test(raw))return;const from=Number(raw);if(from>=draft.blocks.length||from===i)return;draft.blocks.splice(i,0,draft.blocks.splice(from,1)[0]);render()};
      for(const field of el.querySelectorAll('[data-field]'))field.oninput=()=>{draft.blocks[i][field.dataset.field]=field.value;preview()};
      el.querySelector('[data-remove]').onclick=()=>{draft.blocks.splice(i,1);render()};
      for(const b of el.querySelectorAll('[data-move]'))b.onclick=()=>{const j=i+Number(b.dataset.move);if(j<0||j>=draft.blocks.length)return;[draft.blocks[i],draft.blocks[j]]=[draft.blocks[j],draft.blocks[i]];render()};
    }
    preview();
  }
  render();
}
