"use client";
import {useContext,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {LayoutDashboard,Radio,Users,ShieldCheck,ChartColumn,Activity,History,Eye,Target,Plus,MessageSquare} from "lucide-react";
import {auth} from "../../providers";
import {api,useRead,demo} from "../../api";
import {samples} from "../../data";
import {Fixtures} from "./fixtures";
import {Accounts} from "./accounts";
import {Chart,Feed,Viewers} from "./metrics";

const tabs=[["Overview",LayoutDashboard],["Matches",Radio],["Users",Users],["Moderation",MessageSquare],["Analytics",ChartColumn],["Services",Activity],["Activity log",History]] as const;
export function Console({rows}:{rows:any[]}){
 const t=useContext(auth),client=useQueryClient();
 const [tab,select]=useState(0),[busy,wait]=useState(false),[notice,notify]=useState("");
 const queue=useRead("/chat/moderation/pending",10000,t);
 const stats=useRead("/simulations/ops/summary",30000,t);
 const games=useRead("/matches",8000);
 const matches=demo?samples:games.data?.matches||[];
 const pending=demo?[]:queue.data||[];
 const days=demo?Array.from({length:14},(_,i)=>({day:String(i+1),picks:3+i%5,messages:7+i%4})):stats.data?.days||[];
 async function act(path:string,data:any={},method="POST"){
  if(demo||!t||busy)return false;
  wait(true);notify("Saving…");
  try{
   await api(path,t,data,method);
   notify("Saved successfully");
   await client.invalidateQueries({predicate:q=>/^\/(simulations|matches|chat)|^admin-fans/.test(String(q.queryKey[0]))});
   return true;
  }catch(e){notify(e instanceof Error?e.message:"Request failed");return false}
  finally{wait(false)}
 }
 const props={act,busy:busy||demo};
 const moderation=<div className="panel op-box"><div className="op-row"><h3>Moderation queue</h3><span className="op-pill">{pending.length}</span></div>
 {queue.isError?<p>Queue unavailable</p>:!pending.length&&<p>{queue.isLoading?"Loading…":"No messages awaiting review."}</p>}
 {pending.slice(0,tab===0?3:pending.length).map((p:any)=><article className="op-item" key={p.id}><b>{p.matchId}</b><p>{p.text}</p><div className="op-actions">
 {["APPROVED","REJECTED"].map(status=><button disabled={props.busy} key={status} className={status==="APPROVED"?"op-soft":"op-danger"} onClick={()=>{if(status==="APPROVED"||confirm("Reject this message?"))void act("/chat/"+p.id+"/moderate",{status},"PATCH")}}>{status==="APPROVED"?"Approve":"Reject"}</button>)}</div></article>)}
 {tab===0&&pending.length>3&&<button onClick={()=>select(3)}>Review all</button>}</div>;
 const cards=[["Running",Radio,rows.filter(r=>r.status==="RUNNING").length],["Viewers",Eye,<Viewers key="v" rows={rows}/>],["Picks today",Target,days.at(-1)?.picks??"—"],["Accounts",Users,demo?24:stats.data?.users??"—"]] as const;
 return <div className="op">
 <div className="op-side panel"><h3><ShieldCheck/> Admin</h3><div>{tabs.map(([title,Icon],i)=><button key={title} aria-pressed={tab===i} onClick={()=>{select(i);if(!busy)notify("")}}><Icon/>{title}{i===3&&pending.length>0&&<b>{pending.length}</b>}</button>)}</div></div>
 <div className="op-content">
 <div className="op-row"><h1>{tab===0?"Admin overview":tabs[tab][0]}</h1>
 {tab!==1&&<button className="op-primary" onClick={()=>select(1)}><Plus/>Manage fixtures</button>}</div>
 {(notice||demo)&&<div className="op-notice" role="status">{demo?"Read-only preview":notice}</div>}
 {stats.isError&&<p>Analytics unavailable. Check the simulator and gateway.</p>}
 {tab===0&&<div className="op-cards">{cards.map(([label,Icon,value])=><article className="panel" key={label}><Icon/>{label}<strong>{value}</strong></article>)}</div>}
 {tab===0&&<div className="op-columns"><div><Fixtures {...props} rows={rows} matches={matches} compact/><Chart days={days}/></div><div>{moderation}<Feed health/></div></div>}
 {tab===1&&<Fixtures rows={rows} matches={matches} {...props}/>}
 {tab===2&&<Accounts {...props}/>}
 {tab===3&&moderation}
 {tab===4&&<><Chart days={days}/><div className="panel op-box"><h3>Daily totals · IST</h3>{days.slice().reverse().map((d:any)=><div key={d.day} className="op-item op-row"><b>{d.day}</b><span>{d.picks} predictions</span><span>{d.messages} messages</span></div>)}</div></>}
 {tab===5&&<Feed health/>}
 {tab===6&&<Feed/>}
 </div></div>
}
