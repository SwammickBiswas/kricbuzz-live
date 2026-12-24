"use client";
import { Moments } from "../Moments";
import { WinBar } from "../winBar";
import { playerLabel } from "../../players";
import {useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {api,demo,useRead} from "../../api";
import {example} from "../../data";
import {Talk} from "../conversation";
import {Pick} from "../prediction";
import {Leaders} from "../leaders";
import {Trend} from "./trend";
import {Activity} from "lucide-react";

function Pair({m,card,history}:any){
 const bat=card?.batters||[], bowl=card?.bowlers||[];
 const pair=demo?bat.slice(-2):[m.strikerId,m.partnerId].map(id=>bat.find((p:any)=>p.id===id)).filter(Boolean);
 const bowler=demo?bowl[0]:bowl.find((p:any)=>p.id===m.bowlerId);
 const stand=history.filter((b:any)=>b.innings===m.innings).reverse();
 const last=stand.findIndex((b:any)=>b.isWicket);
 const deliveries=last<0?stand:stand.slice(0,last);
 const ready=stand[0]?.seq===m.lastSeq && (last>=0 || m.score.wickets===0 && deliveries.reduce((a:number,b:any)=>a+b.runs,0)===m.score.runs);
 if(m.status!=="LIVE"||!pair.length)return null;
 return <section className="panel kc-pair">
 <div className="kc-top"><strong><Activity size={18}/> On the pitch</strong>{ready&&<span>Partnership <b>{deliveries.reduce((a:number,b:any)=>a+b.runs,0)} ({deliveries.filter((b:any)=>b.isLegal!==false).length})</b></span>}</div>
 <div>{pair.map((p:any,i:number)=><article key={p.id||p.name}>
 <small>{i?"Non-striker":"Striker"}</small><strong>{playerLabel(p)}</strong>
 <b>{p.runs} <span>({p.balls})</span></b><span>SR {p.balls?(100*p.runs/p.balls).toFixed(1):"—"}</span></article>)}
 {bowler&&<article><small>Bowler</small><strong>{playerLabel(bowler)}</strong><b>{bowler.wickets}/{bowler.runs}</b><span>{bowler.overs} ov</span></article>}</div></section>
}

export function Arena({m,balls,tab,children}:any){
 const root="/matches/"+encodeURIComponent(m.id);
 const [since,setSince]=useState(()=>Math.max(0,m.lastSeq-16*m.oversLimit-40));
 const old=useQuery({queryKey:["innings-history",root,m.cycleId,since,Math.floor(m.lastSeq/18)],queryFn:()=>api(root+"/balls?since="+since),enabled:!demo&&!tab,staleTime:Infinity,retry:1});
 const full=[...new Map<number,any>([...(old.data?.balls||[]),...balls].filter(b=>b.cycle===m.cycleId&&b.seq<=m.lastSeq).map(b=>[b.seq,b])).values()].sort((a,b)=>a.seq-b.seq);
 const gap=full.some((b,i)=>i&&b.seq!==full[i-1].seq+1);
 const missing=full.length>0&&(full[0].innings!==1||full[0].score?.runs!==full[0].runs||full[0].over!==1);
 const q=useRead(!tab?root+"/scorecard":"",10000);
 const cards=demo?example(m).scorecard:q.data?.cycleId===m.cycleId?q.data.scorecard:[];
 const card=cards?.find((c:any)=>c.battingTeam===m.battingTeam);
 const [hero,board]=children;
 return <div className="kc-grid"><div className="kc-left">{hero}
 <WinBar m={m} />
 {!tab&&<Pair m={m} card={card} history={gap||missing?[]:full}/>}
 <Moments m={m} rows={full}>{board}</Moments>
 </div><aside>
 {tab!=="predict"&&<Pick m={m}/>}
 {!tab&&( !demo&&(gap||missing||old.isError)?<button className="panel pad" onClick={()=>{if(missing&&since)setSince(Math.max(0,since-300));else void old.refetch()}}>Load complete innings history ↻</button>:<Trend m={m} rows={full}/>)}
 {tab!=="chat"&&<Talk m={m}/>}
 {tab!=="standings"&&<Leaders root={root}/>}
 </aside></div>
}
