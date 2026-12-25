import {useEffect,useState} from "react";
import Link from "next/link";
import {ArrowUpRight,Radio} from "lucide-react";
import {useRead,demo} from "../../api";
import {Flag} from "../common";
import {Fixture,PickRow,identity} from "./model";

export function Teams({match,id}:{match?:Fixture;id:string}){
 return <strong className="pp-teams">{match?.teams?.length?match.teams.map(t=><span key={t}><Flag id={t}/>{t}</span>):id}</strong>
}
function WindowRow({m,picks}:{m:Fixture;picks:PickRow[]}){
 const root="/matches/"+encodeURIComponent(m.id);
 const read=useRead(root+"/questions",3500);
 const q=read.data?.questions?.[0];
 const [now,tick]=useState(0);
 useEffect(()=>{
  if(!q)return;
  tick(Date.now());
  const id=setInterval(()=>tick(Date.now()),500);
  return ()=>clearInterval(id)
 },[q?.closesAt]);
 const left=now&&q&&q.cycle===m.cycleId?Math.ceil((q.closesAt-read.data.serverNow-Math.max(0,now-read.dataUpdatedAt))/1000):0;
 const locked=q&&picks.some(p=>identity(p)===identity(q));
 const active=left>0&&!locked&&!read.isError;
 return <Link className="pp-window" href={root+"/predict"}>
 <div><Teams match={m} id={m.id}/><small>{read.isError?"Window unavailable":read.isLoading?"Checking window…":active?"Over "+q.over+" · "+left+"s left":locked?"Prediction submitted":"Waiting for next over"}</small></div>
 <b className={active?"pp-open":""}>{active?"Predict":"View"}<ArrowUpRight/></b></Link>
}
export function Windows({matches,rows,error}:{matches:Fixture[];rows:PickRow[];error:boolean}){
 const live=matches.filter(m=>m.status==="LIVE");
 return <div className="panel pp-box"><div className="pp-line"><h3><Radio/> Live opportunities</h3><Link href="/matches">Matches ↗</Link></div>
 <p>Pick before the first ball. Earn 10 points for an exact pick, 3 for an adjacent range.</p>
 {error?<p>Fixtures unavailable</p>:!live.length?<p>No matches live right now.</p>:live.map(m=><WindowRow key={m.id} m={m} picks={rows}/>)}
 {demo&&<small>Preview mode</small>}</div>
}
