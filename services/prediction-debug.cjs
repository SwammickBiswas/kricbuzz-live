const { createServer } = require('node:http');
const key = process.env.CLERK_PUBLISHABLE_KEY || '';
if (!/^pk_test_[A-Za-z0-9_=-]+$/.test(key))
  throw Error('Set your development publishable key');
const domain = Buffer.from(key.slice(8), 'base64')
  .toString()
  .replace(/\$$/, '');
if (!/^[a-z0-9.-]+\.clerk\.accounts\.dev$/.test(domain))
  throw Error('Expected a Clerk development instance');
const html = `<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kricbuzz · Prediction desk</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:24px 16px;max-width:900px;background:#eff4f2;color:#102f32;font:15px/1.5 system-ui}header,.row{display:flex;align-items:center;justify-content:space-between;gap:10px}header{font-weight:800;letter-spacing:2px;margin-bottom:20px}section{background:white;padding:22px;border-radius:18px;margin-bottom:14px}#pitch{background:#093f39;color:white}#score{font-size:clamp(28px,6vw,46px);font-weight:750}#link{color:#bcf896}h2{font-size:18px;margin:0 0 10px}button{flex:1;border:0;border-radius:12px;background:#006752;color:white;padding:14px 4px;font:700 15px system-ui;cursor:pointer}button:disabled{background:#ebefed;color:#667771;cursor:default}button:not(:disabled):hover{background:#085042}small{display:block;font-weight:450;margin-top:4px}#result,#stats{color:#076a56;margin-top:12px;font-weight:600}.grid{display:grid;grid-template-columns:1.3fr 1fr;gap:14px}.line{padding:10px 0;border-top:1px solid #eee;font-size:14px}#error{color:#ae3317}#account:only-child{margin:auto}@media(max-width:640px){.grid{display:block}section{padding:16px}}
</style>
<header>KRICBUZZ / DEMO<div id="account"></div></header><div id="error">Loading Clerk…</div>
<main hidden><section id="pitch"><div class="row"><span id="meta"></span><span id="link">Connecting</span></div><div id="score">Loading score…</div></section>
<section><h2 id="window">Waiting for an open over</h2>
<div class="row"><button disabled data-pick="LOW">LOW<small>0–5 runs</small></button><button disabled data-pick="MEDIUM">MEDIUM<small>6–10 runs</small></button><button disabled data-pick="HIGH">HIGH<small>11+ runs</small></button></div>
<div id="result" role="status">Choose once when the buttons turn green. Correct picks earn 10 points.</div><small id="questionError"></small></section>
<div class="grid"><section><h2>My predictions</h2><div id="stats"></div><div id="history"></div></section><section><h2>Cycle leaderboard</h2><div id="leaders"></div><small id="notice"></small></section></div></main>
<script defer crossorigin="anonymous" src="https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
<script defer crossorigin="anonymous" data-clerk-publishable-key="${key}" src="https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>
<script>
const $=id=>document.getElementById(id), buttons=[...document.querySelectorAll('[data-pick]')]
const match='/matches/demo'
let current,sending=false,accepted='',checking=false,refreshing=false,again=false,version=0,seq=0,teams=[]
const code=q=>q?[q.cycle,q.innings,q.over].join('/'):''
async function api(path,auth=false,data){
 const headers={}
 if(auth){
 const token=await Clerk.session.getToken()
 if(!token)throw Error('Sign in again')
 headers.Authorization='Bearer '+token
 }
 if(data)headers['Content-Type']='application/json'
 const r=await fetch('http://localhost:4000/api'+path,{headers,method:data?'POST':'GET',body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(7000)})
 if(!r.ok){
 const err=await r.json().catch(()=>({}))
 throw Error('HTTP '+r.status+' · '+(err.code||err.message||path))
 }
 return r.json()
}
function render(q){
 current=q
 $('window').textContent=q?'Cycle '+q.cycle+' · Innings '+q.innings+' · Predict over '+q.over:'Window closed · Waiting for the next over'
 buttons.forEach(b=>b.disabled=!q||sending||accepted===code(q))
}
async function check(){
 if(checking)return
 checking=true
 const v=version
 try{
 const data=await api(match+'/questions')
 if(v===version)render(data.questions[0])
 $('questionError').textContent=''
 }catch(e){render();$('questionError').textContent=e.message}
 finally{checking=false;if(v!==version)void check()}
}
function list(id,lines){
 $(id).replaceChildren(...(lines.length?lines:['No entries yet']).map(text=>{
 const d=document.createElement('div');d.className='line';d.textContent=text;return d}))
}
async function refresh(){
 if(refreshing){again=true;return}
 refreshing=true
 try{
 const [history,s,b]=await Promise.all([api('/predictions/me',true),api('/predictions/me/stats',true),api(match+'/leaderboard')])
 $('stats').textContent=s.points+' pts · '+s.correct+' correct / '+s.settled+' settled'
 list('history',history.slice(0,10).map(h=>h.matchId+' · C'+h.cycle+' I'+h.innings+' O'+h.over+' · '+h.bucket+' · '+(h.points==null?(h.scoredAt?'Void':'Pending'):h.points+' pts')))
 list('leaders',b.leaders.slice(0,10).map(l=>'#'+l.rank+'   '+l.player+' · '+l.points+' pts'))
 $('error').textContent=''
 }catch(e){$('error').textContent=e.message}
 finally{refreshing=false;if(again){again=false;void refresh()}}
}
buttons.forEach(b=>b.onclick=async()=>{
 if(!current||sending||b.disabled)return
 const {matchId,cycle,innings,over}=current,bucket=b.dataset.pick,k=code(current)
 const started=performance.now();sending=true;render(current);$('result').textContent='Submitting…'
 try{
 await api('/predictions',true,{matchId,cycle,innings,over,bucket})
 accepted=k;$('result').textContent='HTTP 201 · '+bucket+' accepted · C/I/O '+k
 }catch(e){$('result').textContent='Last attempt C/I/O '+k+' · '+e.message+' · '+Math.round(performance.now()-started)+' ms'}
 finally{sending=false;render(current);void refresh();void check()}
})
function paint(x){
 const s=x.score
 $('score').textContent=(x.battingTeam||teams[x.innings-1]||'')+' '+s.runs+'/'+s.wickets+'  ('+s.overs+')'
 $('meta').textContent='Cycle '+(x.cycle??x.cycleId)+' · Innings '+x.innings+' · #'+seq
}
async function connect(){
 try{
 const state=await api(match)
 teams=state.teams;seq=state.lastSeq;paint(state)
 const ws=new WebSocket('ws://localhost:4000/ws?matchId=demo&since='+seq)
 ws.onopen=()=>{$('link').textContent='● Live';void check();void refresh()}
 ws.onclose=retry
 ws.onmessage=e=>{
 const x=JSON.parse(e.data)
 if(x.type==='leaderboard.updated'){$('notice').textContent='WebSocket update · '+new Date().toLocaleTimeString();void refresh();return}
 if(x.type!=='ball'||x.seq<=seq)return
 if(x.seq!==seq+1){ws.close();return}
 seq=x.seq;paint(x);version++;render();void check()
 if(x.inningsComplete||x.overComplete)void refresh()
 }
 }catch{retry()}
}
function retry(){$('link').textContent='Reconnecting…';setTimeout(connect,2500)}
window.addEventListener('load',async()=>{
 try{
 await Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}})
 $('error').textContent=''
 if(!Clerk.isSignedIn){Clerk.mountSignIn($('account'),{forceRedirectUrl:location.origin});return}
 const sid=Clerk.session.id
 Clerk.addListener(({session})=>{if(session?.id!==sid)location.reload()})
 Clerk.mountUserButton($('account'))
 document.querySelector('main').hidden=false
 void connect();void check();void refresh()
 setInterval(()=>{if(!document.hidden)void check()},1000)
 setInterval(()=>{if(!document.hidden)void refresh()},12000)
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
