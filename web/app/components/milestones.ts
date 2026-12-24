type Delivery = {
  seq:number; innings:number; runs:number; batRuns:number; batter:string; bowler:string;
  wides:number; noBalls:number; dismissal?:string; isWicket:boolean;
  score:{runs:number;wickets:number;legalBalls:number;remaining:number;needed?:number|null;phase:string;result?:string}
};
export function analyse(rows:Delivery[], innings:number, last:number) {
  const notes = new Map<number,string[]>();
  const bat = new Map<string,{runs:number;balls:number}>();
  const bowl = new Map<string,{count:number;streak:number}>();
  let stand=0, total=0, legal=0, previous=0, complete=true;
  let recap="", recapSeq=-1, overRuns=0;
  for(const b of rows) {
    if(b.innings!==innings || b.seq>last) continue;
    const s=b.score;
    if(!s) { complete=false; continue; }
    total+=b.runs;
    if(!b.wides&&!b.noBalls) legal++;
    if((previous && previous+1!==b.seq)||total!==s.runs||legal!==s.legalBalls) complete=false;
    previous=b.seq;
    if(!complete) continue;
    const lines:string[]=[];
    const p=bat.get(b.batter)??{runs:0,balls:0};
    const f=bowl.get(b.bowler)??{count:0,streak:0};
    if(!b.wides) p.balls++;
    const mark=50*(1+Math.floor(p.runs/50));
    p.runs+=b.batRuns;
    if(p.runs>=mark) lines.push((mark===50?"Fifty":mark===100?"Century":mark+" runs")+" for "+b.batter+"! "+p.runs+" off "+p.balls+" balls.");
    bat.set(b.batter,p);
    const credited=b.isWicket && !!b.dismissal && b.dismissal!=="RUN_OUT";
    f.streak=credited?f.streak+1:0;
    if(credited){
      f.count++;
      if(f.streak===3) lines.push("Hat-trick for "+b.bowler+"! Three wickets in three deliveries.");
      else if(f.count===3||f.count===5) lines.push(b.bowler+" takes wicket number "+f.count+"!");
    }
    bowl.set(b.bowler,f);
    const partnership=50*(1+Math.floor(stand/50));
    stand+=b.runs;
    if(stand>=partnership) lines.push(partnership+"-run partnership!");
    if(b.isWicket) stand=0;
    overRuns+=b.runs;
    const end=!b.wides&&!b.noBalls&&legal%6===0;
    if(end && s.remaining===6 && s.phase==="LIVE")
      lines.push(s.needed!=null?s.needed+" "+(s.needed===1?"run":"runs")+" needed from the final over.":"One over left. Six balls to set the target.");
    if(lines.length) notes.set(b.seq,lines);
    if(end||s.phase==="FINISHED"||s.phase==="BREAK"){
      recapSeq=b.seq;
      recap=(s.result || (s.phase==="BREAK"?"Innings complete":"Over "+legal/6+" complete, "+overRuns+(overRuns===1?" run":" runs")))+" · "+s.runs+"/"+s.wickets;
      overRuns=0;
    }
  }
  return {notes,recap,recapSeq};
}
