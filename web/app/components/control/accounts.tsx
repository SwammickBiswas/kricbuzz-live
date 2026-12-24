import {useContext,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {auth} from "../../providers";
import {api,demo} from "../../api";
export function Accounts({act,busy}:any){
 const t=useContext(auth),[q,search]=useState(""),[skip,page]=useState(0);
 const read=useQuery({queryKey:["admin-fans",q,skip],queryFn:()=>api("/simulations/ops/users",t,{q,skip}),enabled:!!t&&!demo,retry:false});
 const users=read.data||[];
 return <div className="panel op-box"><h3>User management</h3>
 <p>Disabling a fan restricts application access. Clerk restrictions are managed separately.</p>
 <form className="op-row" onSubmit={e=>{e.preventDefault();search(String(new FormData(e.currentTarget).get("q")||"").trim());page(0)}}>
 <input aria-label="Search accounts" name="q" placeholder="Name, nickname or ID" maxLength={80}/><button className="op-primary">Search</button></form>
 {read.isError?<button onClick={()=>read.refetch()}>Unable to load users · Retry</button>:!users.length&&<p>{read.isLoading?"Loading…":"No matching accounts"}</p>}
 {users.slice(0,20).map((u:any)=><div className="op-row op-item" key={u.id}>
 <div><b>{u.nickname||u.name||"Fan"}</b><small>{u.id.slice(0,8)} · {u.role} · {u.clerkBlocked?"Clerk blocked":u.disabled?"Disabled":"Active"}</small></div>
 {u.role==="FAN"&&!u.clerkBlocked&&<button disabled={busy} className={u.disabled?"op-soft":"op-danger"} onClick={()=>{
 if(confirm((u.disabled?"Enable ":"Disable ")+(u.name||u.nickname||u.id)+" ("+u.id.slice(0,8)+")?"))void act("/simulations/ops/account",{target:u.id,disabled:!u.disabled},"PATCH");
 }}>{u.disabled?"Enable":"Disable"}</button>}</div>)}
 <div className="op-row"><button disabled={!skip} onClick={()=>page(skip-20)}>Previous</button><button disabled={users.length<=20} onClick={()=>page(skip+20)}>Next</button></div></div>
}
