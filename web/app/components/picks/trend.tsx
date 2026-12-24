import {useState} from "react";
import {ChartNoAxesCombined} from "lucide-react";
import {summary} from "./model";

export function Progress({data}:{data:ReturnType<typeof summary>["trend"]}){
 const [pct,setPct]=useState(false);
 const [index,setIndex]=useState<number|null>(null);
 const i=Math.min(index??data.length-1,data.length-1), item=data[i];
 const values=data.map(x=>pct?x.accuracy:x.pts);
 const max=pct?100:Math.max(40,Math.ceil((data.at(-1)?.pts||0)/40)*40);
 const X=(n:number)=>48+n*514/Math.max(1,data.length-1);
 const Y=(v:number)=>166-148*v/max;
 const path=values.map((v,j)=>(j?"L":"M")+X(j)+" "+Y(v)).join(" ");
 return <div className="panel pp-box">
 <div className="pp-line"><h3><ChartNoAxesCombined/> Performance</h3>
 <div className="pp-switch">{["Points","Accuracy"].map((v,j)=><button key={v} aria-pressed={pct===!!j} onClick={()=>setPct(!!j)}>{v}</button>)}</div></div>
 {!item?<div className="empty">Your first settled pick starts the chart.</div>:<>
 <p>Running {pct?"accuracy":"points"} across {data.length} recent settled picks</p>
 <svg className="pp-chart" viewBox="0 0 580 190" role="img" aria-label={pct?"Accuracy trend":"Points progression"} onPointerMove={e=>{
 const r=e.currentTarget.getBoundingClientRect();
 setIndex(Math.min(data.length-1,Math.max(0,Math.round(((e.clientX-r.left)*580/r.width-48)*(data.length-1)/514))));
 }} onPointerLeave={()=>setIndex(null)}>
 <defs><linearGradient id="pp-fill" x2="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".25"/><stop offset="1" stopColor="var(--accent)" stopOpacity=".01"/></linearGradient></defs>
 {[0,1,2,3,4].map(k=><g key={k}><text x="38" y={Y(k*max/4)+4} textAnchor="end">{k*max/4}{pct?"%":""}</text><path d={"M48 "+Y(k*max/4)+"h514"} stroke="var(--line)" strokeDasharray="4 5"/></g>)}
 <path d={path+" L"+X(data.length-1)+" 166 H48 Z"} fill="url(#pp-fill)"/>
 <path d={path} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinejoin="round"/>
 {values.map((v,j)=><g key={j}><circle cx={X(j)} cy={Y(v)} r={data.length>20?2:4} fill="var(--accent)"/>{j%Math.ceil(data.length/8)===0&&<text x={X(j)} y="186" textAnchor="middle">{j+1}</text>}</g>)}
 <path d={"M"+X(i)+" 14V166"} stroke="var(--accent)" strokeDasharray="3 4"/>
 <circle cx={X(i)} cy={Y(values[i])} r="6" stroke="var(--accent)" strokeWidth="3" fill="var(--card)"/>
 </svg>
 <input aria-label="Inspect settled pick" type="range" min={0} max={data.length-1} value={i} onChange={e=>setIndex(+e.target.value)}/>
 <div className="pp-line pp-caption"><span>Pick {i+1} · {item.p.matchId} · Over {item.p.over}</span><b>{values[i]}{pct?"%":" pts"}</b></div></>}
 </div>
}
