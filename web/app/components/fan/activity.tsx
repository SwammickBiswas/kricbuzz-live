import {CalendarDays} from "lucide-react";
import {useState} from "react";
export function Activity({days}:{days:{day:string;count:number}[]}){
 const [selected,select]=useState("");
 const today=new Date(Date.now()+19800000);
 const offset=(today.getUTCDay()+6)%7;
 const cells=Array.from({length:84},(_,i)=>{
   const diff=i-77-offset;
   const day=new Date(+today+diff*86400000).toISOString().slice(0,10);
   return {day,future:diff>0,count:days.find(d=>d.day===day)?.count||0};
 });
 const active=cells.find(c=>c.day===selected)||cells[77+offset];
 return <div className="panel fp-box">
 <h3><CalendarDays/> Prediction activity</h3>
 <p>{cells.reduce((n,c)=>n+c.count,0)} picks · 12 weeks including this week · IST</p>
 <div className="fp-map">
 {cells.map(c=><button key={c.day} disabled={c.future} data-level={Math.min(4,c.count)}
 aria-label={c.day+" · "+c.count+" picks"} title={c.day+" · "+c.count+" picks"}
 aria-pressed={c===active} onFocus={()=>select(c.day)} onClick={()=>select(c.day)} onMouseEnter={()=>select(c.day)}/>)}
 </div>
 <div className="fp-split"><small>{new Date(active.day).toLocaleDateString("en-IN",{day:"numeric",month:"short",timeZone:"UTC"})} · {active.count} picks</small><small>Left to right · Mon–Sun ↓</small></div>
 </div>
}
