const { createServer } = require('node:http');
const key = process.env.CLERK_PUBLISHABLE_KEY || '';
if (!/^pk_test_[A-Za-z0-9_=-]+$/.test(key))
  throw Error('Set your development publishable key');
const domain = Buffer.from(key.slice(8), 'base64')
  .toString()
  .replace(/\$$/, '');
if (!/^[a-z0-9.-]+\.clerk\.accounts\.dev$/.test(domain))
  throw Error('Expected a Clerk development instance');
const html = `<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kricbuzz · Match control</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:24px 16px;max-width:900px;background:#eff4f2;color:#102f32;font:15px/1.5 system-ui}header,.row{display:flex;align-items:center;justify-content:space-between;gap:10px}header{font-weight:800;letter-spacing:2px;margin-bottom:20px}section{background:white;padding:22px;border-radius:18px;margin-bottom:14px}#pitch{background:#093f39;color:white}#score{font-size:clamp(28px,6vw,46px);font-weight:750}#link{color:#bcf896}h2{font-size:18px;margin:0 0 10px}button{flex:1;border:0;border-radius:12px;background:#006752;color:white;padding:14px 4px;font:700 15px system-ui;cursor:pointer}button:disabled{background:#ebefed;color:#667771;cursor:default}button:not(:disabled):hover{background:#085042}small{display:block;font-weight:450;margin-top:4px}#result,#stats{color:#076a56;margin-top:12px;font-weight:600}.grid{display:grid;grid-template-columns:1.3fr 1fr;gap:14px}.line{padding:10px 0;border-top:1px solid #eee;font-size:14px}#error{color:#ae3317}#account:only-child{margin:auto}@media(max-width:640px){.grid{display:block}section{padding:16px}}
#count{font-weight:750;font-variant-numeric:tabular-nums;color:#006752}#bar{height:7px;background:#e4eeea;border-radius:9px;margin:7px 0 16px;overflow:hidden}#fill{height:100%;width:0;background:#008865}#result{overflow-wrap:anywhere}
#feed{max-height:290px;overflow:auto;overflow-wrap:anywhere}#chatForm{display:flex;gap:8px;margin-top:12px}#say{flex:5;min-width:0;border:1px solid #adbfba;border-radius:10px;padding:12px;font:inherit}#chat button{flex:none;padding:9px 13px;font-size:14px}#chat .line button{margin-left:8px;font-size:12px;padding:4px 8px}#chat small{margin:9px 0;color:#43645c}#chat details{margin-top:14px}#queue{overflow-wrap:anywhere}#askForm{display:flex;gap:8px;margin:14px auto}#askText{min-width:0;flex:5;border-radius:10px;border:1px solid #a8c5bb;padding:12px;font:inherit}#analyst{overflow-wrap:anywhere}#analyst summary{cursor:pointer;padding-top:12px}#recap{border-left:3px solid #019676;background:#eff9f5;padding:12px;margin:10px 0}#aiMode{color:#006752;font-weight:650}#askAnswer{font-weight:550}#rooms{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:16px}#rooms a{color:#006752;background:white;border:1px solid #cdded9;border-radius:12px;padding:9px;text-decoration:none}#rooms a.active{color:white;background:#006752}#controls{padding:14px;background:white;margin-bottom:14px;border-radius:12px}#controls summary{cursor:pointer;font-weight:700}#controls button{flex:none;font-size:13px;padding:9px 13px}#controls input{padding:7px;border:1px solid #ccc;border-radius:6px;max-width:145px}#controls label{display:grid;font-size:13px;gap:5px}.actions{display:flex;align-items:end;gap:9px;flex-wrap:wrap;margin:10px auto}
</style>
<header>KRICBUZZ / LIVE<div id="account"></div></header><div id="error">Loading Clerk…</div>
<main hidden><nav id="rooms"></nav>
<details id="controls" hidden><summary>Admin · Match simulator</summary>
<div id="simulation"></div><div class="actions" id="commands"></div>
<form id="timings" class="actions">
<label>Ball (ms)<input required id="ballMs" type="number" min="1000" max="60000"></label>
<label>Picks (ms)<input required id="windowMs" type="number" min="5000" max="15000"></label>
<label>Innings break (ms)<input required id="inningsMs" type="number" min="1000" max="600000"></label>
<label>Cycle break (ms)<input required id="breakMs" type="number" min="1000" max="3600000"></label>
<label>Repeat<input type="checkbox" id="repeat"></label><button>Save timing</button></form>
<details><summary>Create another fixture</summary>
<form class="actions" id="fixture">
<label>Match ID<input id="newId" required placeholder="eng-nz" pattern="[a-z0-9_\\-]{1,48}"></label>
<label>First team<input required id="teamA" placeholder="ENG"></label><label>Second team<input required id="teamB" placeholder="NZ"></label>
<label>Overs<input id="overs" value="20" type="number" min="1" max="20" required></label>
<label>Schedule (local, optional)<input id="when" type="datetime-local"></label>
<button>Create</button></form></details>
<div class="actions"><button id="examples">Add missing demo fixtures and start stopped ones</button></div>
<small id="simStatus" role="status"></small></details><section id="pitch"><div class="row"><span id="meta"></span><span id="link">Connecting</span></div><div id="score">Loading score…</div></section>
<section><h2 id="window">Waiting for an open over</h2>
<div id="count"></div><div id="bar"><div id="fill"></div></div><div class="row"><button disabled data-pick="LOW">LOW<small>0–5 runs</small></button><button disabled data-pick="MEDIUM">MEDIUM<small>6–10 runs</small></button><button disabled data-pick="HIGH">HIGH<small>11+ runs</small></button></div>
<div id="result" role="status">Choose once when the buttons turn green. Correct picks earn 10 points.</div><small id="questionError"></small></section>
<section id="analyst"><div class="row"><h2>Match analyst</h2><small id="aiMode"></small></div><div id="recap">Waiting for the next completed over</div><div id="commentary"></div><form id="askForm"><input id="askText" required maxlength="300" aria-label="Cricket question" placeholder="Who is leading the scoring?"><button id="askButton">Ask</button></form><small>When Gemini is enabled, your question and match stats go to Google. Avoid personal information.</small><p id="askAnswer" role="status"></p><details><summary>My recent questions</summary><div id="answers"></div></details></section><section id="chat"><div class="row"><h2>Match chat</h2><span id="viewers">Connecting</span></div><button id="older" hidden>Earlier messages</button><div id="feed" aria-live="polite"></div><form id="chatForm"><input id="say" placeholder="Talk about the match" maxlength="300" required aria-label="Message"><button id="sendChat">Send</button></form><small id="chatStatus" role="status"></small><details id="mod" hidden><summary>Moderation</summary><button id="review">Load pending</button><div id="queue"></div></details></section><div class="grid"><section><h2>My predictions</h2><div id="stats"></div><div id="history"></div></section><section><h2>Cycle leaderboard</h2><div id="leaders"></div><small id="notice"></small></section></div></main>
<script defer crossorigin="anonymous" src="https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
<script defer crossorigin="anonymous" data-clerk-publishable-key="${key}" src="https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>
<script>
const $=id=>document.getElementById(id), buttons=[...document.querySelectorAll('[data-pick]')]
const selected=new URLSearchParams(location.search).get('match')||'demo'
if(!/^[a-zA-Z0-9_-]{1,64}$/.test(selected))throw Error('Invalid match')
const match='/matches/'+selected
let current,sending=false,accepted='',refreshing=false,again=false,version=0,seq=0,teams=[]
const code=q=>q?[q.cycle,q.innings,q.over].join('/'):''
async function api(path,auth=false,data,method){
 const headers={}
 if(auth){
 const token=await Clerk.session.getToken()
 if(!token)throw Error('Sign in again')
 headers.Authorization='Bearer '+token
 }
 if(data)headers['Content-Type']='application/json'
 const r=await fetch('http://localhost:4000/api'+path,{headers,method:method||(data?'POST':'GET'),body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(path.includes("/ai/")?13000:7000)})
 if(!r.ok){
 const err=await r.json().catch(()=>({}))
 throw Error('HTTP '+r.status+' · '+(err.code||err.message||path))
 }
 return r.json()
}
let online=false,queued=null,locked=-1,fallback,request=0,phase='',known=new Set()
const remaining=q=>q?Math.max(0,q.until-Date.now()):0
function tick(){
 const ms=remaining(current)
 if(current&&!ms){locked=Math.max(locked,seq);render();return}
 $('fill').style.width=Math.min(100,ms/(current?.duration||15000)*100)+'%'
 $('fill').style.background=ms<4000?'#ca5a21':'#008865'
 $('count').textContent=current?Math.ceil(ms/1000)+'s remaining · '+(known.has(code(current))||accepted===code(current)?'Pick recorded':'One pick per over'):''
}
function render(q){
 current=q
 $('window').textContent=q?'Cycle '+q.cycle+' · Innings '+q.innings+' · Predict over '+q.over:phase||'Window closed · Waiting for the next over'
 buttons.forEach(b=>b.disabled=!online||!q||sending||known.has(code(q))||accepted===code(q))
 tick()
}
function openFrame(x,lag=0){
 if(!online||x.matchId!==selected||x.seq<seq||x.seq<=locked)return
 const left=x.closesAt-x.serverNow-lag
 if(!(left>0&&left<=15000))return
 const q={...x,duration:left,until:Date.now()+left}
 if(x.seq>seq){queued=q;return}
 if(current&&code(q)===code(current))q.until=Math.min(q.until,current.until)
 clearTimeout(fallback);version++;phase='';$('questionError').textContent='';render(q)
}
async function check(){
 if(!online)return
 const v=version,id=++request,start=performance.now()
 try{
 const data=await api(match+'/questions')
 if(!online||v!==version||id!==request||data.seq<seq)return
 $('questionError').textContent=''
 if(data.questions.length)openFrame({...data.questions[0],seq:data.seq,serverNow:data.serverNow},(performance.now()-start)/2)
 else render()
 }catch(e){if(online&&v===version)$('questionError').textContent=e.message}
}
setInterval(tick,100)
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&online){tick();void check();void refresh()}})
function list(id,lines){
 $(id).replaceChildren(...(lines.length?lines:['No entries yet']).map(text=>{
 const d=document.createElement('div');d.className='line';d.textContent=text;return d}))
}
async function refresh(){
 if(refreshing){again=true;return}
 refreshing=true
 try{
 const [history,s,b]=await Promise.all([api('/predictions/me',true),api('/predictions/me/stats',true),api(match+'/leaderboard')])
 known=new Set(history.filter(h=>h.matchId===selected).map(code));render(current)
 $('stats').textContent=s.points+' pts · '+s.correct+' correct / '+s.settled+' settled'
 list('history',history.slice(0,10).map(h=>h.matchId+' · C'+h.cycle+' I'+h.innings+' O'+h.over+' · '+h.bucket+' · '+(h.points==null?(h.scoredAt?'Void':'Pending'):h.points+' pts')))
 list('leaders',b.leaders.slice(0,10).map(l=>'#'+l.rank+'   '+l.player+' · '+l.points+' pts'))
 $('error').textContent=''
 }catch(e){$('error').textContent=e.message}
 finally{refreshing=false;if(again){again=false;void refresh()}}
}
buttons.forEach(b=>b.onclick=async()=>{
 if(!online||!remaining(current)||sending||b.disabled)return
 const {matchId,cycle,innings,over}=current,bucket=b.dataset.pick,k=code(current)
 const started=performance.now();sending=true;render(current);$('result').textContent='Submitting…'
 try{
 await api('/predictions',true,{matchId,cycle,innings,over,bucket})
 known.add(k);accepted=k;$('result').textContent='HTTP 201 · '+bucket+' accepted · C/I/O '+k
 }catch(e){if(e.message.includes('ALREADY_PREDICTED'))accepted=k
 if(/WINDOW_|STALE_CYCLE/.test(e.message)&&code(current)===k){locked=seq;render()}
 $('result').textContent='Last attempt C/I/O '+k+' · '+e.message+' · '+Math.round(performance.now()-started)+' ms'}
 finally{sending=false;render(current);void refresh()}
})
function paint(x){
 const s=x.score
 $('score').textContent=(x.battingTeam||teams[x.innings-1]||'')+' '+s.runs+'/'+s.wickets+'  ('+s.overs+')'
 $('meta').textContent='Cycle '+(x.cycle??x.cycleId)+' · Innings '+x.innings+' · #'+seq
}
let cycle=0,cursor=null,admin=false,requestId=0
const lines=new Map(),removed=new Set()
const statusChat=t=>$('chatStatus').textContent=t
function btn(row,name,fn){
 const b=document.createElement('button');b.textContent=name;b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){statusChat(e.message)}finally{b.disabled=false}};row.append(b)
}
function drawChat(scroll=true){
 const el=$('feed'),old=el.scrollHeight
 el.replaceChildren()
 const sorted=[...lines.values()].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id))
 if(!sorted.length)el.textContent='Be the first to comment this cycle.'
 for(const m of sorted){
 const row=document.createElement('div');row.className='line'
 const label=document.createElement('strong');label.textContent=m.author+' · '
 row.append(label,document.createTextNode(m.text))
 if(admin)btn(row,'Remove',async()=>{await api('/chat/'+m.id,true,null,'DELETE');drop(m.id)})
 el.append(row)
 }
 el.scrollTop=scroll?el.scrollHeight:el.scrollTop+el.scrollHeight-old
 $('older').hidden=!cursor
}
function drop(id){removed.add(id);lines.delete(id);drawChat()}
function add(m){if(m.cycle===cycle&&m.matchId===selected&&!removed.has(m.id))lines.set(m.id,m)
 if(lines.size>300)lines.delete(lines.keys().next().value)
}
async function loadChat(older=false){
 const rid=++requestId
 try{
 const r=await api(match+'/chat'+(older&&cursor?'?before='+encodeURIComponent(cursor):''))
 if(rid!==requestId||r.cycle!==cycle)return
 cursor=r.next;r.messages.forEach(add);drawChat(!older)
 }catch(e){statusChat(e.message)}
}
const commentary=new Map()
let recapSeq=-1
function aiFrame(f){
 if(f.cycle!==cycle||f.matchId!==selected)return
 if(f.type==='ai.summary'&&f.seq>=recapSeq){
 recapSeq=f.seq
 $('recap').textContent=f.source+' · #'+f.seq+' · '+f.text
 }
 if(f.type==='ai.commentary'){
 if(!commentary.has(f.seq)||f.source)commentary.set(f.seq,'#'+f.seq+' · '+(f.source?f.source+' · ':'')+f.text)
 const keys=[...commentary.keys()].sort((a,b)=>b-a)
 keys.slice(12).forEach(k=>commentary.delete(k))
 list('commentary',keys.slice(0,5).map(k=>commentary.get(k)))
 }
}
async function questions(c){
 try{const rows=await api(match+'/ai/questions',true)
 if(c===cycle)list('answers',rows.map(r=>'#'+r.asOfSeq+' · '+r.question+' — '+r.answer))
 }catch(e){$('answers').textContent=e.message}
}
async function loadAi(c){
 commentary.clear();recapSeq=-1;$('recap').textContent='Waiting for the next completed over';$('commentary').textContent='';$('askAnswer').textContent='';$('answers').textContent=''
 void questions(c)
 try{
 const feed=await api(match+'/ai/feed')
 if(c!==cycle||feed.cycle!==cycle)return
 $('aiMode').textContent=feed.configured?'Gemini configured':'Local mode'
 if(feed.summary)aiFrame(feed.summary)
 feed.balls.forEach(b=>aiFrame({type:'ai.commentary',cycle:c,matchId:selected,seq:b.seq,text:b.commentary}))
 }catch(e){$('aiMode').textContent='Feed unavailable'}
}
$('askForm').onsubmit=async e=>{
 e.preventDefault()
 const c=cycle,question=$('askText').value.trim()
 if(!question||$('askButton').disabled)return
 $('askButton').disabled=true;$('askAnswer').textContent='Checking match facts…'
 try{
 const reply=await api(match+'/ai/questions',true,{question})
 if(c===cycle&&reply.cycle===cycle){
 $('askAnswer').textContent=reply.source+' · #'+reply.asOfSeq+' · '+reply.answer
 $('askText').value='';void questions(c)
 }
 }catch(err){$('askAnswer').textContent=err.message}
 finally{$('askButton').disabled=false}
}
function room(c){
 if(!c)return
 cycle=c;void loadAi(c);cursor=null;lines.clear();removed.clear();drawChat();void loadChat()
}
$('older').onclick=()=>loadChat(true)
$('chatForm').onsubmit=async e=>{
 e.preventDefault()
 if(!online||!cycle||$('sendChat').disabled)return
 const text=$('say').value.trim()
 if(!text)return
 $('sendChat').disabled=true
 try{
 const m=await api(match+'/chat',true,{cycle,text})
 $('say').value=''
 statusChat(m.status==='PENDING'?'Waiting for moderator review':'Approved · waiting for live delivery')
 if(lines.has(m.id))statusChat('Delivered')
 }catch(err){statusChat(err.message)}finally{$('sendChat').disabled=false}
}
async function reviewQueue(){
 const data=await api('/chat/moderation/pending',true)
 $('queue').replaceChildren()
 if(!data.length)$('queue').textContent='Nothing pending'
 for(const m of data){
 const row=document.createElement('div');row.className='line';row.textContent=m.matchId+' · C'+m.cycle+' · '+m.text
 for(const status of ['APPROVED','REJECTED'])btn(row,status,async()=>{await api('/chat/'+m.id+'/moderate',true,{status},'PATCH');row.remove()})
 $('queue').append(row)
 }
}
$('review').onclick=()=>reviewQueue().catch(e=>statusChat(e.message))
const timings=['ballMs','windowMs','inningsMs','breakMs']
const path='/simulations/'+selected
async function fixtures(){
 const {matches}=await api('/matches')
 $('rooms').replaceChildren()
 for(const m of matches){
 const a=document.createElement('a')
 a.textContent=(m.teams||[m.id]).join(' vs ')+' · '+m.id
 a.href='?match='+encodeURIComponent(m.id)
 if(m.id===selected)a.className='active'
 $('rooms').append(a)
 }
 return matches.some(m=>m.id===selected)
}
async function displayControls(){
 const row=await api(path+'/status',true)
 $('simulation').textContent=selected+' · '+row.status+' · Due '+new Date(row.nextAt).toLocaleString()
 for(const n of timings)$(n).value=row[n]
 $('repeat').checked=row.repeat
 $('commands').replaceChildren()
 for(const cmd of ({STOPPED:['start'],FINISHED:['start'],RUNNING:['pause','stop'],PAUSED:['resume','stop']})[row.status]||[]){
 btn($('commands'),cmd,()=>control(async()=>{await api(path+'/'+cmd,true,{},'POST');await displayControls()}))
 }
 btn($('commands'),'Refresh',()=>control(displayControls))
}
async function control(fn){
 $('simStatus').textContent='Working…'
 try{await fn();$('simStatus').textContent='Saved'}catch(e){$('simStatus').textContent=e.message}
}
$('timings').onsubmit=e=>{
 e.preventDefault();void control(async()=>{
 const data={repeat:$('repeat').checked}
 for(const k of timings)data[k]=Number($(k).value)
 await api(path+'/config',true,data,'PATCH')
 await displayControls()
 })
}
$('fixture').onsubmit=e=>{
 e.preventDefault();void control(async()=>{
 const data={id:$('newId').value.trim(),teamA:$('teamA').value.trim().toUpperCase(),teamB:$('teamB').value.trim().toUpperCase(),overs:Number($('overs').value)}
 if($('when').value)data.startAt=new Date($('when').value).toISOString()
 await api('/simulations',true,data)
 location.search='?match='+encodeURIComponent(data.id)
 })
}
$('examples').onclick=()=>control(async()=>{
 const rows=await api('/simulations',true)
 for(const [id,teamA,teamB] of [['demo','IND','AUS'],['eng-nz','ENG','NZ'],['sa-pak','SA','PAK']]){
 const old=rows.find(r=>r.matchId===id)
 if(!old)await api('/simulations',true,{id,teamA,teamB})
 if(!old||old.status==='STOPPED')await api('/simulations/'+id+'/start',true,{})
 }
 location.search='?match=demo'
})
async function init(){
 try{const exists=await fixtures()
 if(exists)void connect()
 else $('score').textContent='Select or create a fixture'
 try{await api('/simulations',true);admin=true;$('controls').hidden=false;$('mod').hidden=false;drawChat()
 if(exists)await displayControls()
 else {$('controls').open=true;$('timings').hidden=true}
 }catch(e){if(!e.message.includes('403'))$('error').textContent=e.message}
 }catch(e){$('error').textContent=e.message}
}
async function connect(){
 try{
 const state=await api(match)
 teams=state.teams;seq=state.lastSeq;paint(state)
 const ws=new WebSocket('ws://localhost:4000/ws?matchId='+selected+'&since='+seq)
 ws.onopen=()=>{online=true;room(state.cycleId??state.cycle);phase='';$('link').textContent='● Live';void check();void refresh()}
 ws.onclose=retry
 ws.onmessage=e=>{
 const x=JSON.parse(e.data)
 if(x.type==='ai.commentary'||x.type==='ai.summary'){aiFrame(x);return}
 if(x.type==='chat.viewers'){$('viewers').textContent=x.viewers+' watching';return}
 if(x.type==='chat.message'){if(x.cycle===cycle){add(x);drawChat();statusChat('Live message received')}return}
 if(x.type==='chat.deleted'){if(x.cycle===cycle)drop(x.id);return}
 if(x.type==='prediction.open'){openFrame(x);return}
 if(x.type==='prediction.locked'){locked=Math.max(locked,x.seq);if(x.seq===seq)render();return}
 if(x.type==='prediction.settled'){$('notice').textContent='Settlement received';return}
 if(x.type==='leaderboard.updated'){$('notice').textContent='WebSocket update · '+new Date().toLocaleTimeString();void refresh();return}
 if(x.type!=='ball'||x.seq<=seq)return
 if(x.seq!==seq+1){ws.close();return}
 if(x.cycle&&x.cycle!==cycle)room(x.cycle)
 seq=x.seq;paint(x);version++;clearTimeout(fallback)
 phase=x.matchComplete?'Match complete':x.inningsComplete?'Innings break':''
 render()
 if(queued&&queued.seq<=seq){
   if(queued.seq===seq&&seq>locked&&remaining(queued)>0)render(queued)
   queued=null
 }
 if(x.overComplete&&!phase&&!current)fallback=setTimeout(()=>void check(),1800+Math.random()*900)
 if(x.inningsComplete||x.opening&&x.over===1)void refresh()
 }
 }catch{retry()}
}
function retry(){$('viewers').textContent='Reconnecting';online=false;version++;queued=null;clearTimeout(fallback);phase='Reconnecting';render();$('link').textContent='Reconnecting…';setTimeout(connect,2500)}
window.addEventListener('load',async()=>{
 try{
 await Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}})
 $('error').textContent=''
 if(!Clerk.isSignedIn){Clerk.mountSignIn($('account'),{forceRedirectUrl:location.origin+location.search});return}
 const sid=Clerk.session.id
 Clerk.addListener(({session})=>{if(session?.id!==sid)location.reload()})
 Clerk.mountUserButton($('account'))
 document.querySelector('main').hidden=false
 void init()
 }catch{$('error').textContent='Check Clerk development settings and reload.'}
})
</script>`;
createServer((req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(html);
}).listen(3000, 'localhost', () => console.log('http://localhost:3000'));
