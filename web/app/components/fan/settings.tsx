import {useContext,useEffect,useState} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {SlidersHorizontal,Moon,Sun} from "lucide-react";
import {auth} from "../../providers";
import {api,demo} from "../../api";
import {teams} from "../../data";

export function Settings({profile,fallback,save}:{profile?:{nickname:string;team:string};fallback:string;save:(data:any)=>void}){
 const [nick,setNick]=useState(profile?.nickname||"");
 const [team,setTeam]=useState(profile?.team||"");
 const [message,status]=useState("");
 const [busy,wait]=useState(false);
 const [dark,setDark]=useState(false);
 const token=useContext(auth),cache=useQueryClient();
 useEffect(()=>{
  const sync=()=>setDark(localStorage.theme==="dark");
  sync();window.addEventListener("kric-theme",sync);
  return ()=>window.removeEventListener("kric-theme",sync);
 },[]);
 return <div className="panel fp-box">
 <h3><SlidersHorizontal/> Preferences</h3>
 {profile&&<form onSubmit={async e=>{
  e.preventDefault();wait(true);status("");
  try{
   const body={nickname:nick.trim(),team};
   const data=demo?body:await api("/predictions/me/profile",token,body);
   setNick(data.nickname);save(data);
   status(demo?"Preview only":"Saved. Rankings may take a few seconds to refresh.");
   void cache.invalidateQueries({predicate:q=>String(q.queryKey[0]).includes("leaderboard")});
  }catch(err){status(err instanceof Error?err.message:"Unable to save")}
  finally{wait(false)}
 }}>
 <label>Public nickname<input placeholder={fallback} value={nick} minLength={3} maxLength={24} onChange={e=>{setNick(e.target.value);status("")}}/></label>
 <small>Shown on leaderboards. Use 3–24 letters, numbers, spaces, _ or -. Clear to reset.</small>
 <label>Favourite team<select value={team} onChange={e=>{setTeam(e.target.value);status("")}}>
 <option value="">No favourite</option>{Object.entries(teams).map(([id,[name]])=><option key={id} value={id}>{name}</option>)}
 </select></label>
 <button disabled={busy} className="fp-save">{busy?"Saving…":"Save preferences"}</button>
 <small role="status">{message}</small>
 </form>}
 <div className="fp-split fp-theme"><b>Appearance</b><button aria-pressed={dark} onClick={()=>{
 localStorage.theme=dark?"light":"dark";window.dispatchEvent(new Event("kric-theme"));
 }}>{dark?<Moon/>:<Sun/>}{dark?"Dark":"Light"}</button></div>
 </div>
}
