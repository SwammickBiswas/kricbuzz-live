const files = {
  "Moments.tsx":
    '"use client";\nimport {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";\nimport {analyse} from "./milestones";\nimport {playerText} from "../players";\nimport styles from "./moments.module.css";\n\nconst Context=createContext(analyse([],0,0));\nexport const useMoments=()=>useContext(Context);\nexport function Moments({rows,m,children}:{rows:any[];m:any;children:ReactNode}){\n  const data=analyse(rows,m.innings,m.lastSeq);\n  const seen=useRef(m.lastSeq);\n  const [alert,setAlert]=useState<{seq:number;innings:number;text:string}|null>(null);\n  useEffect(()=>{\n    if(m.lastSeq<=seen.current || rows.at(-1)?.seq!==m.lastSeq) return;\n    const fresh=Array.from(data.notes).filter(([seq])=>seq>seen.current);\n    if(fresh.length) setAlert({seq:m.lastSeq,innings:m.innings,text:playerText(fresh.flatMap(([,v])=>v).join(" "))});\n    seen.current=m.lastSeq;\n  },[data,m.lastSeq,m.innings,rows]);\n  useEffect(()=>{\n    if(!alert)return;\n    const timer=setTimeout(()=>setAlert(null),4800);\n    return ()=>clearTimeout(timer);\n  },[alert]);\n  return <Context.Provider value={data}>\n    {alert && alert.innings===m.innings && <div key={alert.seq} role="status" className={styles.toast}>\n      <strong>Match moment</strong>{alert.text}\n      <button aria-label="Dismiss milestone" onClick={()=>setAlert(null)}>×</button>\n    </div>}\n    {children}\n  </Context.Provider>;\n}\nexport function MomentLine({seq}:{seq:number}){\n  const lines=useMoments().notes.get(seq);\n  return lines?.length?<p className={styles.note}>{playerText(lines.join(" "))}</p>:null;\n}\n',
  "milestones.ts":
    'type Delivery = {\n  seq:number; innings:number; runs:number; batRuns:number; batter:string; bowler:string;\n  wides:number; noBalls:number; dismissal?:string; isWicket:boolean;\n  score:{runs:number;wickets:number;legalBalls:number;remaining:number;needed?:number|null;phase:string;result?:string}\n};\nexport function analyse(rows:Delivery[], innings:number, last:number) {\n  const notes = new Map<number,string[]>();\n  const bat = new Map<string,{runs:number;balls:number}>();\n  const bowl = new Map<string,{count:number;streak:number}>();\n  let stand=0, total=0, legal=0, previous=0, complete=true;\n  let recap="", recapSeq=-1, overRuns=0;\n  for(const b of rows) {\n    if(b.innings!==innings || b.seq>last) continue;\n    const s=b.score;\n    if(!s) { complete=false; continue; }\n    total+=b.runs;\n    if(!b.wides&&!b.noBalls) legal++;\n    if((previous && previous+1!==b.seq)||total!==s.runs||legal!==s.legalBalls) complete=false;\n    previous=b.seq;\n    if(!complete) continue;\n    const lines:string[]=[];\n    const p=bat.get(b.batter)??{runs:0,balls:0};\n    const f=bowl.get(b.bowler)??{count:0,streak:0};\n    if(!b.wides) p.balls++;\n    const mark=50*(1+Math.floor(p.runs/50));\n    p.runs+=b.batRuns;\n    if(p.runs>=mark) lines.push((mark===50?"Fifty":mark===100?"Century":mark+" runs")+" for "+b.batter+"! "+p.runs+" off "+p.balls+" balls.");\n    bat.set(b.batter,p);\n    const credited=b.isWicket && !!b.dismissal && b.dismissal!=="RUN_OUT";\n    f.streak=credited?f.streak+1:0;\n    if(credited){\n      f.count++;\n      if(f.streak===3) lines.push("Hat-trick for "+b.bowler+"! Three wickets in three deliveries.");\n      else if(f.count===3||f.count===5) lines.push(b.bowler+" takes wicket number "+f.count+"!");\n    }\n    bowl.set(b.bowler,f);\n    const partnership=50*(1+Math.floor(stand/50));\n    stand+=b.runs;\n    if(stand>=partnership) lines.push(partnership+"-run partnership!");\n    if(b.isWicket) stand=0;\n    overRuns+=b.runs;\n    const end=!b.wides&&!b.noBalls&&legal%6===0;\n    if(end && s.remaining===6 && s.phase==="LIVE")\n      lines.push(s.needed!=null?s.needed+" "+(s.needed===1?"run":"runs")+" needed from the final over.":"One over left. Six balls to set the target.");\n    if(lines.length) notes.set(b.seq,lines);\n    if(end||s.phase==="FINISHED"||s.phase==="BREAK"){\n      recapSeq=b.seq;\n      recap=(s.result || (s.phase==="BREAK"?"Innings complete":"Over "+legal/6+" complete, "+overRuns+(overRuns===1?" run":" runs")))+" · "+s.runs+"/"+s.wickets;\n      overRuns=0;\n    }\n  }\n  return {notes,recap,recapSeq};\n}\n',
  "moments.module.css":
    ".toast{position:fixed;z-index:1100;top:calc(12px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);box-sizing:border-box;width:min(420px,92vw);padding:15px 44px 15px 19px;background:#06332f;color:white;border-left:5px solid #baff55;border-radius:14px;box-shadow:0 8px 24px #001e2340;font-size:15px;line-height:1.45;animation:arrive .26s ease-out}\n.toast strong{display:block;text-transform:uppercase;letter-spacing:.12em;font-size:11px;color:#baff55;margin-bottom:3px}\n.toast button{position:absolute;right:4px;top:4px;background:transparent;color:white;border:0;font-size:24px;width:40px;height:40px;cursor:pointer}\n.note{margin:7px 0 0;padding:6px 10px;border-left:3px solid #069c79;background:#0daf8418;color:inherit;font-weight:650;line-height:1.5}\n@keyframes arrive{from{opacity:0;transform:translate(-50%,-12px)}}\n@media(prefers-reduced-motion:reduce){.toast{animation:none}}\n",
};
const fs = require("node:fs");
const dir = "web/app/components/";
const paths = ["centre/arena.tsx", "commentary.tsx"];
const originals = paths.map((p) => fs.readFileSync(dir + p, "utf8"));
function edit(s, re, sub) {
  if (!re.test(s))
    throw Error("Unexpected component layout. Nothing changed. Check " + re);
  return s.replace(re, sub);
}
let [a, c] = originals;
a = edit(a, /import /, 'import { Moments } from "../Moments";\nimport ');
a = edit(a, /\{\s*board\s*\}/, "<Moments m={m} rows={full}>{board}</Moments>");
c = edit(
  c,
  /import /,
  'import { MomentLine, useMoments } from "./Moments";\nimport ',
);
c = edit(
  c,
  /const \[more,/,
  `const {recap,recapSeq}=useMoments();
  const summary=feed.data?.summary;
  const currentSummary=recapSeq>=0 && summary?.cycle===cycle && summary?.seq===recapSeq ? summary.text || recap : recap;
  const [more,`,
);
c = edit(c, /feed\.data\?\.summary\?\.cycle\s*===\s*cycle/, "currentSummary");
c = edit(
  c,
  /playerText\(feed\.data\.summary\.text\)/,
  "playerText(currentSummary)",
);
c = edit(
  c,
  /(\{playerText\(\s*deliveryLine\([\s\S]*?\}\s*<\/div>)/,
  "$1\n            <MomentLine seq={b.seq} />",
);
for (const p of Object.keys(files))
  if (fs.existsSync(dir + p))
    throw Error(p + " already exists. Nothing changed.");
const written = [];
try {
  for (const [p, body] of Object.entries(files)) {
    fs.writeFileSync(dir + p, body, { flag: "wx" });
    written.push(p);
  }
  paths.forEach((p, i) => fs.writeFileSync(dir + p, [a, c][i]));
} catch (e) {
  paths.forEach((p, i) => fs.writeFileSync(dir + p, originals[i]));
  written.forEach((p) => fs.unlinkSync(dir + p));
  throw e;
}
console.log(
  "Installed match milestones, banners and current-innings summaries.",
);
