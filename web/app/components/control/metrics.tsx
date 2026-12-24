import {useContext,useState} from "react";
import {useQueries} from "@tanstack/react-query";
import {api,demo,useRead} from "../../api";
import {auth} from "../../providers";
import {Activity,ChartColumn} from "lucide-react";
export function Viewers({rows}:{rows:any[]}){
 const counts=useQueries({queries:rows.map(r=>({queryKey:["/matches/"+r.matchId+"/viewers"],queryFn:()=>api("/matches/"+encodeURIComponent(r.matchId)+"/viewers"),refetchInterval:20000,enabled:!demo,retry:false}))});
 return <>{demo?128:counts.some(c=>c.isError||c.data?.viewers==null)?"—":counts.reduce((n,c)=>n+Number(c.data.viewers),0)}</>
}
export function Chart({days}:any){
 const [metric,set]=useState("picks");
 const peak=Math.max(1,...days.map((d:any)=>d[metric]));
 return <div className="panel op-box">
 <div className="op-row"><h3><ChartColumn/>Engagement</h3>
 <div className="op-actions">{["picks","messages"].map(k=><button className={metric===k?"op-primary":"op-soft"} key={k} onClick={()=>set(k)}>{k}</button>)}</div></div>
 <p>Last 14 days · IST · {days.reduce((n:number,d:any)=>n+d[metric],0)} {metric}</p>
 {days.length?<div className="op-bars">{days.map((d:any,i:number)=><div key={i} title={d.day+" · "+d[metric]+" "+metric}>
 <b>{d[metric]}</b><i style={{height:(d[metric]/peak*72)+"%"}}/><small>{d.day.split(" ")[0]}</small></div>)}</div>:<p>Analytics unavailable</p>}
 </div>
}
export function Feed({health=false}){
 const token=useContext(auth);
 const q=useRead("/simulations/ops/"+(health?"health":"activity"),health?30000:15000,token);
 const rows=demo?(health?[{name:"match",port:4002,up:true}]:[]):q.data||[];
 return <div className="panel op-box"><div className="op-row"><h3><Activity/>{health?"Service connectivity":"Recent changes"}</h3><button disabled={demo||q.isFetching} onClick={()=>q.refetch()}>Refresh</button></div>
 <p>{health?"TCP connections from the gateway · every 30s":"Latest 80 changes, including automatic transitions"}</p>
 {q.isError?<p>Could not load this panel.</p>:!rows.length&&<p>{q.isLoading?"Loading…":"No recorded changes yet."}</p>}
 {!q.isError&&rows.map((r:any,i:number)=><div className="op-row op-item" key={i}>
 {health?<><b>{r.name}-service · {r.port}</b><span className="op-pill" data-live={r.up}>{r.up?"Reachable":"Unreachable"}</span></>:<><div><b>{r.event}</b><small>{r.subject}</small></div><small>{new Date(r.at).toLocaleString()}</small></>}
 </div>)}</div>
}
