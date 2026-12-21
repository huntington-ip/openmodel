export const ui = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenModel</title><style>
*{box-sizing:border-box}body{margin:0;background:#fcfcfb;color:#1f1e22;font:16px/1.36 "Helvetica Neue",Arial,sans-serif;letter-spacing:-.013em}
canvas{position:absolute;top:0;left:0;width:100%;height:235px;z-index:-1;pointer-events:none}
main{max-width:1030px;margin:auto;padding:0 32px 25px}
header,footer,.row,.actions,.label,.bar,.agent,.switch{display:flex;align-items:center;justify-content:space-between;gap:12px}
header{margin:0 -22px}.brand,.flat{background:white;padding:5px 9px;display:flex;align-items:center;gap:6px;font-size:17px;font-weight:550;letter-spacing:-.04em}
h1,h2{margin:0;font-weight:500;line-height:1;letter-spacing:-.025em}
h1{font-size:clamp(50px,7.3vw,94px);text-align:center;margin:28px 0 44px;letter-spacing:-.043em;font-weight:550;color:#26252a}
h2{font-size:31px}.layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.09fr);gap:8%}
button,input,select{font:inherit;letter-spacing:-.02em;color:inherit;border:1px solid #a9a8ac;background:white;min-width:0;border-radius:0;padding:10px}
button{cursor:pointer;background:#202022;font-weight:500;font-size:15px;color:white;white-space:nowrap;border:1px solid #202022}
button:hover{color:black;background:#c6ebff}button:disabled{cursor:default;opacity:.5}.flat{color:#18181a;border:none;font-size:16px}
input,select{width:100%;caret-color:#b10a71}input::placeholder{color:#66636a}input[type=checkbox]{accent-color:#161619;width:16px;height:16px;margin:0}
:focus-visible{outline:3px solid #2653aa;outline-offset:3px}::selection{background:#ffc4ea;color:#121214}
label,.label{font-size:15px;font-weight:500;margin:19px 0 6px}.row input,.row select{flex:1}.row button{flex-shrink:0}.row{gap:5px}
.actions{justify-content:start;margin-top:20px;gap:5px}.check{display:flex;gap:9px;align-items:center;font-weight:400}
.agent,.switch{border-bottom:1px solid #d3d1d3;min-height:60px;padding:9px 0}.agent b,.switch b{font-size:19px;display:block;letter-spacing:-.025em;font-weight:500}.agent code{color:#57555b;font-size:12px;letter-spacing:0}.agent button{display:flex;align-items:center;gap:14px;padding:7px 10px}
small{font-size:13px;color:#5a5860;font-weight:400}.bar select{width:auto;max-width:51%;font-size:14px;padding:7px}
#status{font-size:15px;min-height:21px;margin:14px 0;overflow-wrap:anywhere}#status.bad{color:#a01b39}
[hidden]{display:none!important}#folder{flex:1;text-align:right}#choose{font-size:14px;border:1px solid #bdbdc3}footer{border-top:1px solid #aaa8ac;padding:14px 0;margin-top:24px;color:#57555b;font-size:13px;align-items:baseline}#folder{overflow-wrap:anywhere}svg{flex-shrink:0}
#manual{margin-top:8px}#agents{margin:10px 0 24px}.note{font-size:14px;line-height:1.42;color:#585660;margin:9px 0 0}.switch{min-height:51px}
.switch button{padding:0;background:#dbdadd;border:0;border-radius:18px;width:46px;height:26px;position:relative;flex-shrink:0}
.switch button:before{content:"";position:absolute;left:4px;top:4px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .18s ease-out}
.switch button[aria-checked=true]{background:#19181a}.switch button[aria-checked=true]:before{transform:translateX(20px);background:#ff8dde}
.switch button:hover{outline:2px solid #97959a;outline-offset:1px}
.switch span{font-size:13px;color:#545259;text-align:right;overflow-wrap:anywhere;margin-left:auto;max-width:45%}
#test,#refresh{background:white;color:#1e1e22;border-color:#a9a8ac}#test:hover,#refresh:hover,.flat:hover{background:#ffd2ee}
#saved{font-size:14px}#switches{margin-top:8px}.switch b{font-size:17px}
@media(max-width:780px){main{max-width:530px;padding:0 18px}.layout{display:block}header{margin:0 -10px}h1{margin:25px 0 40px}canvas{height:165px}h2{font-size:26px}.agent code{font-size:11px}.agent button{gap:7px}section+section{margin-top:24px}footer{display:block}#folder{display:block;margin-top:6px}.switch span{max-width:35%}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><canvas aria-hidden="true"></canvas><main>
<header><div class="brand"><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 7 12 2 22 7 12 12ZM2 12l10 5 10-5M2 17l10 5 10-5" fill="none" stroke="currentColor" stroke-width="2.3"/></svg>OpenModel</div><button class="flat" id="quit">Quit launcher</button></header>
<h1>OpenModel</h1>
<div class="layout"><section>
<div class="bar"><h2>Connection</h2><select id="saved" aria-label="Saved endpoints"></select></div>
<label class="label" for="endpoint">Endpoint <small>OpenAI-compatible URL</small></label>
<input id="endpoint" type="url" spellcheck="false" autocomplete="off" placeholder="http://localhost:11434/v1">
<label class="label" for="key">API key <small id="keyState">Optional</small></label>
<input type="password" id="key" autocomplete="off" placeholder="Enter a key if required">
<label class="label" for="model">Model</label>
<div class="row"><select id="model"></select><button id="refresh">Refresh</button></div>
<input id="manual" hidden placeholder="Enter model ID" aria-label="Model ID">
<label class="check"><input id="chatOnly" type="checkbox">Use Chat Completions only</label>
<div class="actions"><button id="save" class="primary">Save &amp; apply</button><button id="test">Test model</button></div>
<div id="status" role="status" aria-live="polite"></div>
<p class="note">Save applies this model to every enabled switch. Keys stay in your local settings file.</p>
</section><section>
<h2>Launch an agent</h2>

<div id="agents"></div>
<h2>App overrides</h2>
<div id="switches"></div>
<p class="note">On uses the selected model. Off restores your usual settings. Keep OpenModel running while overrides are on.</p>
</section></div>
<footer><span>Working folder</span><code id="folder"></code><button id="choose" class="flat" hidden>Change folder</button></footer>
</main><script nonce="NONCE">
function sky(){
 const canvas=document.querySelector('canvas'),ctx=canvas.getContext('2d')
 const w=canvas.width=Math.min(1800,innerWidth),h=canvas.height=canvas.offsetHeight
 const frame=ctx.createImageData(w,h),d=frame.data
 let seed=9287
 function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
 const grid=Array.from({length:65536},random)
 const sample=(x,y)=>grid[(x&255)+256*(y&255)]
 const mix=(a,b,t)=>a+(b-a)*t
 function noise(x,y){const i=Math.floor(x),j=Math.floor(y);return mix(mix(sample(i,j),sample(i+1,j),x-i),mix(sample(i,j+1),sample(i+1,j+1),x-i),y-j)-.5}
 const colors=[[242,42,164],[255,151,199],[105,178,219],[115,208,233],[135,103,244],[255,73,168],[243,141,187]]
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
   let x=i/w,y=j/h,f=0
   for(let k=1;k<=64;k*=2)f+=noise(x*9*k,y*3*k)/k
   const u=Math.max(0,Math.min(5.999,x*6+.7*f+.3*Math.sin(11*x+4*y)))
   const a=Math.floor(u),grain=(random()-.5)*64
   const strength=Math.pow(Math.max(0,1-y+.19*f*(1-y)),1.27)
   const pos=(j*w+i)*4
   for(let c=0;c<3;c++)d[pos+c]=mix(c===2?251:252,mix(colors[a][c],colors[a+1][c],u-a)+grain+f*38,strength)
   d[pos+3]=255
 }
 ctx.putImageData(frame,0,0)
}
sky()
let redraw
window.onresize=()=>{clearTimeout(redraw);redraw=setTimeout(sky,150)}
const $=id=>document.getElementById(id)
let version=0
const state=(msg,bad=false)=>{$('status').textContent=msg;$('status').className=bad?'bad':''}
async function api(action,data={}){
 const r=await fetch('/'+action,{method:'POST',headers:{'content-type':'application/json','x-openmodel':'NONCE'},body:JSON.stringify(data)})
 const j=await r.json()
 if(!r.ok)throw Error(j.error?.message||j.error||'Request failed')
 return j
}
function values(){
 return {endpoint:$('endpoint').value.trim(),key:$('key').value||undefined,model:$('model').value||$('manual').value.trim(),chatOnly:$('chatOnly').checked}
}
function options(ids,current){
 const list=$('model')
 list.replaceChildren(...ids.map(x=>new Option(x,x)),new Option('Enter a model ID…',''))
 list.value=ids.includes(current)?current:ids.find(x=>!/(embed|rerank|whisper|tts)/i.test(x))||''
 $('manual').hidden=!!list.value
 $('manual').value=list.value?'':current
}
async function refresh(){
 const stamp=++version
 const c=values()
 if(!c.endpoint)return state('Enter an endpoint.',true)
 state('Looking for models…')
 try{
  const {ids}=await api('models',c)
  if(stamp!==version)return
  options(ids,c.model)
  state(ids.length+' models available')
 }catch(e){if(stamp===version){options([],c.model);state(e.message,true)}}
}
function agent(name,label,installed){
 const row=document.createElement('div')
 row.className='agent'
 row.innerHTML='<div><b></b><code></code></div><button class="primary">Launch <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13 13 3M3 3h10v10" fill="none" stroke="currentColor" stroke-width="1.8"/></svg></button>'
 row.querySelector('b').textContent=label
 row.querySelector('code').textContent='openmodel launch '+name
 const btn=row.querySelector('button')
 if(!installed){btn.disabled=true;btn.textContent='Not installed'}
 btn.onclick=()=>action('launch',btn,name)
 $('agents').append(row)
}
function switches(data){
 $('switches').replaceChildren()
 for(const [name,title] of Object.entries({chatgpt:'ChatGPT · Codex','claude-desktop':'Claude Desktop','claude-code':'Claude Code'})){
  const s=data[name]
  const el=document.createElement('div')
  el.className='switch'
  el.innerHTML='<b></b><span></span><button role="switch"></button>'
  el.querySelector('b').textContent=title
  el.querySelector('span').textContent=s.pending?'Restore needed':s.on?s.model:s.installed?'Default':'Not found'
  const btn=el.querySelector('button')
  btn.setAttribute('aria-checked',String(s.on))
  btn.setAttribute('aria-label',title+' override')
  btn.disabled=!s.installed&&!s.on
  btn.onclick=async()=>{
    const c=values()
    if(!s.on&&(!c.endpoint||!c.model))return state('Choose a model first.',true)
    if(s.pending)return state('Close other launchers and run openmodel restore.',true)
    const params={...c,name,on:!s.on}
    btn.disabled=true
    try{
     let result=await api('switch',params)
     if(result.confirm){
       if(!confirm('Restart '+result.confirm+' to switch models? Anything it is running will stop. Save any open work first.'))return
       result=await api('switch',{...params,restart:true})
     }
     switches(result.switches)
     state(title+(s.on?' restored.':' connected.')+(name==='claude-code'?' Start a new Claude Code session.':''))
    }catch(e){state(e.message,true);$('status').scrollIntoView({block:'center'})}finally{btn.disabled=false}
  }
  $('switches').append(el)
 }
}
async function init(endpoint){
 const data=await api('state',{endpoint})
 $('endpoint').value=data.endpoint
 $('key').value=''
 $('keyState').textContent=data.hasKey?'Saved locally':'Optional'
 $('key').placeholder=data.hasKey?'Leave blank to keep saved key':'Enter a key if required'
 $('chatOnly').checked=data.chatOnly
 $('saved').replaceChildren(...data.profiles.map(x=>new Option(new URL(x).host,x)),new Option('New endpoint…',''))
 $('saved').value=data.profiles.includes(data.endpoint)?data.endpoint:''
 switches(data.switches)
 $('folder').textContent=data.folder
 $('choose').hidden=!data.canPickFolder
 $('agents').replaceChildren()
 for(const [n,l] of Object.entries({codex:'Codex',claude:'Claude Code',opencode:'OpenCode'}))agent(n,l,data.clients.includes(n))
 options(data.model?[data.model]:[],data.model)
 await refresh()
}
async function action(name,button,client){
 const c=values()
 if(!c.endpoint||!c.model)return state('Enter an endpoint and select a model.',true)
 version++
 button.disabled=true
 state(name==='test'?'Waiting for a short reply…':name==='save'?'Saving…':'Opening terminal…')
 try{
  const r=await api(name,{...c,client})
  if(name!=='test')await init(c.endpoint)
  state(name==='test'?'Reply received from '+r.model:name==='save'?'Saved '+r.model:'Launched '+client+' with '+r.model)
 }catch(e){state(e.message,true)}finally{button.disabled=false}
}
$('model').onchange=()=>{$('manual').hidden=!!$('model').value;state('')}
$('refresh').onclick=refresh
$('choose').onclick=async()=>{
 try{$('folder').textContent=(await api('folder')).folder}catch(e){state(e.message,true)}
}
$('endpoint').oninput=()=>{version++;$('key').value='';$('keyState').textContent='Optional';$('key').placeholder='Enter a key if required';options([],'');$('saved').value='';state('')}
$('saved').onchange=()=>{if($('saved').value)init($('saved').value).catch(e=>state(e.message,true));else{$('endpoint').value='';$('endpoint').oninput();$('endpoint').focus()}}
for(const name of ['save','test'])$(name).onclick=()=>action(name,$(name))
$('quit').onclick=async()=>{if(document.querySelector('[aria-checked=true]')&&!confirm('Restore the original settings and disconnect OpenModel? Restart open agents afterward.'))return;await api('quit');document.querySelector('main').textContent='OpenModel has closed. You can close this tab.'}
init().catch(e=>state(e.message,true))
</script></body></html>`
