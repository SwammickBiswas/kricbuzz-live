"use client";
import { Flag, name } from "./common";
import { chances, type MatchInput } from "./probability";
import styles from "./winBar.module.css";

export function WinBar({m}:{m:MatchInput}) {
  const result = chances(m);
  if (!result) return null;
  const {first,second,percent:[a,tie,b]} = result;
  const final = m.status === "FINISHED";
  const label = (v:number) => final ? v+"%" : v===0 ? "<0.1%" : v===100 ? ">99.9%" : v.toFixed(1)+"%";
  return <section className={"panel "+styles.card} aria-label="Match outcome probabilities">
    <div className={styles.top}>
      <strong>{final ? "Final result" : "Win probability"}</strong>
      <small>{final ? (tie === 100 ? "Match tied" : name(a>b?first:second)+" won") : "Simulation estimate"}</small>
    </div>
    <div className={styles.values} aria-live="polite" aria-atomic="true">
      <span><Flag id={first}/>{first}<b>{label(a)}</b></span>
      <small>Tie {label(tie)}</small>
      <span><b>{label(b)}</b>{second}<Flag id={second}/></span>
    </div>
    <div className={styles.bar} aria-hidden="true">
      {[a,tie,b].map((value,i)=><i key={i} style={{width:value+"%"}}/>)}
    </div>
    {!final && <details className={styles.info}>
      <summary>How is this calculated?</summary>
      Estimates use the simulator’s delivery odds, runs, balls left, wickets and free hits.
      Both teams use the same scoring rules. Player reputation and past results have no effect.
      A tie means level scores when the chase ends.
    </details>}
  </section>;
}
