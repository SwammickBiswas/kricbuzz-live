"use client";
import {useContext} from "react";
import {auth} from "../../providers";
import {demo,useRead} from "../../api";
import {Console} from "../../components/control/console";
import {samples} from "../../data";
import "./console.css";
export default function Page(){
 const token=useContext(auth);
 const q=useRead(token?"/simulations":"",8000,token);
 if(!demo&&(!token||!q.data||q.isError))return <div className="panel pad" role="status">{q.isLoading?"Checking access…":"Admin access unavailable. Check your account or simulator connection."}<button onClick={()=>q.refetch()}>Retry</button></div>;
 return <Console rows={demo?samples.map((m,i)=>({matchId:m.id,status:i===2?"PAUSED":"RUNNING",ballMs:3000,windowMs:15000,inningsMs:30000,breakMs:60000,repeat:true})):q.data}/>;
}
