"use client";
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {analyse} from "./milestones";
import {playerText} from "../players";
import styles from "./moments.module.css";

const Context=createContext(analyse([],0,0));
export const useMoments=()=>useContext(Context);
export function Moments({rows,m,children}:{rows:any[];m:any;children:ReactNode}){
  const data=analyse(rows,m.innings,m.lastSeq);
  const seen=useRef(m.lastSeq);
  const [alert,setAlert]=useState<{seq:number;innings:number;text:string}|null>(null);
  useEffect(()=>{
    if(m.lastSeq<=seen.current || rows.at(-1)?.seq!==m.lastSeq) return;
    const fresh=Array.from(data.notes).filter(([seq])=>seq>seen.current);
    if(fresh.length) setAlert({seq:m.lastSeq,innings:m.innings,text:playerText(fresh.flatMap(([,v])=>v).join(" "))});
    seen.current=m.lastSeq;
  },[data,m.lastSeq,m.innings,rows]);
  useEffect(()=>{
    if(!alert)return;
    const timer=setTimeout(()=>setAlert(null),4800);
    return ()=>clearTimeout(timer);
  },[alert]);
  return <Context.Provider value={data}>
    {alert && alert.innings===m.innings && <div key={alert.seq} role="status" className={styles.toast}>
      <strong>Match moment</strong>{alert.text}
      <button aria-label="Dismiss milestone" onClick={()=>setAlert(null)}>×</button>
    </div>}
    {children}
  </Context.Provider>;
}
export function MomentLine({seq}:{seq:number}){
  const lines=useMoments().notes.get(seq);
  return lines?.length?<p className={styles.note}>{playerText(lines.join(" "))}</p>:null;
}
