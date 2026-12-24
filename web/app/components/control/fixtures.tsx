import Link from "next/link";
import {ArrowUpRight,Settings2,Plus} from "lucide-react";
import {Flag,name} from "../common";
import {teams} from "../../data";
export function Fixtures({rows,matches,act,busy,compact=false}:any){
 return <div className="panel op-box">
 <div className="op-row"><h3>Match control</h3><small>{rows.length} fixtures</small></div>
 {!compact&&<details className="op-create"><summary><Plus/>New fixture</summary>
 <form className="op-form" onSubmit={async e=>{
 e.preventDefault();const form=e.currentTarget,fd=new FormData(form);
 const data={...Object.fromEntries(fd),overs:Number(fd.get("overs"))};
 if(await act("/simulations",data))form.reset();
 }}>
 <label>Match ID<input name="id" required pattern="[a-z0-9_\-]{1,48}" placeholder="ind-eng"/></label>
 {["teamA","teamB"].map((k,i)=><label key={k}>Team {i+1}<input list="op-teams" name={k} required pattern="[A-Z]{2,8}" placeholder={i?"ENG":"IND"}/></label>)}
 <datalist id="op-teams">{Object.keys(teams).map(t=><option key={t} value={t}>{name(t)}</option>)}</datalist>
 <label>Overs<input name="overs" required type="number" min={1} max={20} defaultValue={20}/></label>
 <button className="op-primary" disabled={busy}>Create fixture</button></form></details>}
 {rows.map((r:any)=>{
 const id=r.matchId, m=matches.find((v:any)=>v.id===id),url="/simulations/"+encodeURIComponent(id);
 const actions=r.status==="RUNNING"?["pause","stop"]:r.status==="PAUSED"?["resume","stop"]:["STOPPED","FINISHED"].includes(r.status)?["start"]:[];
 return <article className="op-fixture" key={id}>
 <div className="op-row"><Link href={"/matches/"+encodeURIComponent(id)}>
 {m?m.teams.map((t:string)=><span key={t}><Flag id={t}/>{t}</span>):id}<ArrowUpRight/></Link>
 <small className="op-pill" data-live={r.status==="RUNNING"}>{r.status}</small></div>
 <div className="op-row"><div><b>{m?.score?m.battingTeam+" "+m.score.runs+"/"+m.score.wickets+" ("+m.score.overs+")":id}</b>
 <small>{id} · {r.ballMs/1000}s per ball · {r.windowMs/1000}s window</small></div>
 <div className="op-actions">{actions.map(a=><button key={a} className={a==="stop"?"op-danger":"op-soft"} disabled={busy} onClick={()=>{if(a!=="stop"||confirm("Stop "+id+"?"))void act(url+"/"+a)}}>{a}</button>)}</div></div>
 {!compact&&<details><summary><Settings2/>Simulation timing</summary><form className="op-form" onSubmit={e=>{
 e.preventDefault();const fd=new FormData(e.currentTarget);
 void act(url+"/config",{...Object.fromEntries(["ballMs","windowMs","inningsMs","breakMs"].map(k=>[k,Math.round(Number(fd.get(k))*1000)])),repeat:fd.has("repeat")},"PATCH");
 }}>
 {["ballMs","windowMs","inningsMs","breakMs"].map((k,i)=><label key={k}>{["Ball delay","Prediction window","Innings break","Match break"][i]} (s)<input required name={k} type="number" min={i===1?5:1} max={[60,15,600,3600][i]} step=".001" defaultValue={r[k]/1000}/></label>)}
 <label><input type="checkbox" name="repeat" defaultChecked={r.repeat}/> Repeat match</label>
 <button className="op-primary" disabled={busy}>Save timing</button></form></details>}
 </article>})}
 {!rows.length&&<p>No fixtures yet.</p>}</div>
}
