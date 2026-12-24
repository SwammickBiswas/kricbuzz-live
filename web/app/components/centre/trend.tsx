"use client";
import {useState} from "react";
import {ChartSpline} from "lucide-react";
import {demo} from "../../api";

export function Trend({m,rows}:any){
 const [rate,setRate]=useState(false);
 const [focus,setFocus]=useState<number|null>(null);
 const series=[1,2].map(n=>{
  const balls=rows.filter((b:any)=>b.innings===n);
  const team=n===m.innings?m.battingTeam:m.teams.find((t:string)=>t!==m.battingTeam);
  let sum=demo?m.score.runs-balls.reduce((a:number,b:any)=>a+b.runs,0):0;
  const points=balls.map((b:any)=>{
   sum+=b.runs;
   const [o,d]=String(b.score?.overs||"0.0").split(".").map(Number);
   const legal=b.score?.legalBalls??(o*6+(d||0));
   const runs=b.score?.runs??sum;
   return {x:legal/6,y:rate?(legal?runs*6/legal:0):runs,w:b.isWicket,over:b.score?.overs};
  });
  return {team,points};
 }).filter(s=>s.points.length);
 if(!series.length)return null;
 const limit=m.oversLimit, top=Math.ceil(Math.max(1,...series.flatMap(s=>s.points.map((p:any)=>p.y)))/4)*4;
 const X=(x:number)=>32+296*x/limit,Y=(y:number)=>146-132*y/top;
 const color=["var(--accent)","#df8830"];
 const cursor=focus??Math.ceil(Math.max(...series.map(s=>s.points.at(-1).x)));
 return <div className="panel pad kc-trend">
 <h3><ChartSpline/> Innings comparison</h3>
 <div className="kc-mode">{["Worm","Run rate"].map((v,i)=><button key={v} aria-pressed={rate===!!i} onClick={()=>setRate(!!i)}>{v}</button>)}</div>
 <svg viewBox="0 0 344 175" role="img" aria-label={rate?"Cumulative runs per over":"Total runs by over"} onPointerMove={e=>{
 const r=e.currentTarget.getBoundingClientRect();
 setFocus(Math.min(limit,Math.max(0,Math.round(((e.clientX-r.left)*344/r.width-32)*limit/296))));
 }} onPointerLeave={()=>setFocus(null)}>
 {[0,1,2,3,4].map(i=><g key={i}><path d={"M32 "+Y(top*i/4)+"h296"} stroke="var(--line)" strokeDasharray="3 4"/><text x="24" y={Y(top*i/4)+4} textAnchor="end">{top*i/4}</text><text x={X(limit*i/4)} y="166" textAnchor="middle">{limit*i/4}</text></g>)}
 {series.map(({team,points},i)=><g key={team}>
 <polyline fill="none" stroke={color[i]} strokeWidth="2.5" strokeLinejoin="round" points={(demo?"":"32,146 ")+points.map((p:any)=>X(p.x)+","+Y(p.y)).join(" ")}/>
 {points.map((p:any,j:number)=>p.w||j===points.length-1?<circle key={j} cx={X(p.x)} cy={Y(p.y)} r="4" fill={p.w?"#ef505f":color[i]} stroke="var(--card)"/>:null)}
 </g>)}
 <path d={"M"+X(cursor)+" 10v136"} stroke="var(--muted)" strokeDasharray="3 3"/>
 </svg>
 <input aria-label="Compare at over" type="range" min={0} max={limit} value={cursor} onChange={e=>setFocus(+e.target.value)}/>
 <div className="kc-legend"><button onClick={()=>setFocus(null)}>Over {cursor} {focus!==null?"↺":""}</button>
 {series.map(({team,points},i)=>{
 const p=points.filter((p:any)=>p.x<=cursor).at(-1);
 return <b key={team} style={{color:color[i]}}>{team} {p?(rate?p.y.toFixed(2):p.y)+" ("+p.over+")":"—"}</b>
 })}</div><small>Red dots mark wickets{demo?" · Recent deliveries only":""}</small>
 </div>
}
