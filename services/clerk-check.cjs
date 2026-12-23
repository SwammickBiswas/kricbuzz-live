const http = require('node:http');
const key = (process.env.CLERK_PUBLISHABLE_KEY || '').trim();
if (!/^pk_test_[A-Za-z0-9_=-]+$/.test(key))
  throw Error(
    'Set CLERK_PUBLISHABLE_KEY to the development pk_test_ key in .env',
  );
const host = Buffer.from(key.slice(8), 'base64').toString().replace(/\$$/, '');
if (!/^[a-z0-9-]+\.clerk\.accounts\.dev$/.test(host))
  throw Error(
    'Expected a Clerk development instance. Check CLERK_PUBLISHABLE_KEY.',
  );
const page = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Krikbuzz • Login check</title>
<style>
body{margin:0;background:#eff5f4;color:#102f31;font:16px/1.55 system-ui}
main{max-width:520px;margin:7vh auto;padding:20px}
small{color:#006853;letter-spacing:2px;font-weight:750}h1{margin:6px 0 20px}
.action{border:0;background:#006853;color:white;padding:13px 18px;border-radius:9px;cursor:pointer;font-weight:bold;margin:16px 6px 6px 0}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:white;padding:18px;border-radius:10px}
pre:empty{display:none}
</style>
<main><small>KRIKBUZZ / LOCAL TEST</small><h1>Account access</h1>
<div id="account"></div>
<div id="checks" hidden><button class="action" id="me">Check profile</button>
<button class="action" id="admin-check">Check admin access</button></div>
<pre role="status" id="result">Loading Clerk…</pre></main>
<script defer crossorigin="anonymous" src="https://${host}/npm/@clerk/ui@1/dist/ui.browser.js"></script>
<script defer crossorigin="anonymous" data-clerk-publishable-key="${key}" src="https://${host}/npm/@clerk/clerk-js@6/dist/clerk.browser.js"></script>
<script>
window.addEventListener('load',async()=>{
 const out=document.querySelector('#result'), box=document.querySelector('#account');
 try {
  await Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}});
  out.textContent='';
  if(!Clerk.isSignedIn){
   Clerk.mountSignIn(box,{routing:'hash',signUpFallbackRedirectUrl:location.origin, fallbackRedirectUrl:location.origin});
   Clerk.addListener(({session})=>{if(session?.status==='active')location.replace(location.origin+'/');});
   return;
  }
  Clerk.mountUserButton(box);
  document.querySelector('#checks').hidden=false;
  for(const id of ['me','admin-check']){
   document.getElementById(id).onclick=async()=>{
    out.textContent='Checking…';
    try{
     const token=await Clerk.session.getToken();
     if(!token){out.textContent='Session expired. Reload and sign in.';return;}
     const res=await fetch('http://localhost:4000/api/auth/'+id,{
       headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error'});
     const data=await res.json().catch(()=>({}));
     let text='HTTP '+res.status+' • '+id;
     if(id==='me' && res.ok){
       const user=data.user||data;
       text+='\\nClerk ID matches session: '+(user.clerkId===Clerk.user.id?'yes':'no')+
        '\\nRole: '+(user.role||'missing')+'\\nClerk ID: '+user.clerkId;
     }else if(!res.ok) text+='\\n'+(data.message||res.statusText);
     out.textContent=text;
    }catch{out.textContent='Request failed. Check gateway port 4000 and CORS for http://localhost:3000.';}
   };
  }
 }catch{out.textContent='Clerk failed to load. Check the development publishable key and browser console.';}
});
</script></html>`;
http
  .createServer((req, res) => {
    if (req.headers.host !== 'localhost:3000') {
      res.writeHead(403);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
    });
    res.end(page);
  })
  .listen(3000, 'localhost', () => console.log('Open http://localhost:3000'));
