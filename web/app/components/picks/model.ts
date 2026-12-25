export type PickRow = {
 matchId:string; cycle:number; innings:number; over:number; bucket:string;
 points:number|null; scoredAt?:string|null; parent?:{runs:number}; actualRuns?:number
}
export type Fixture = {id:string;teams:string[];cycleId:number;status:string}
export const result=(p:PickRow)=>p.points==null?(p.scoredAt?"Void":"Pending"):p.points===10?"Correct":p.points===3?"Partial":"Incorrect";
export const ranges:Record<string,string>={LOW:"0–5",MEDIUM:"6–10",HIGH:"11+"};
export function identity(p:Pick<PickRow,"matchId"|"cycle"|"innings"|"over">){
 return [p.matchId,p.cycle,p.innings,p.over].join(":")
}
export function summary(rows:PickRow[]){
 const done=rows.filter(p=>p.points!=null);
 const firstMiss=done.findIndex(p=>p.points!==10);
 const streak=firstMiss<0?done.length:firstMiss;
 let pts=0,hits=0;
 const trend=done.reverse().map((p,i)=>{
  pts+=p.points!;
  if(p.points===10) hits++;
  return {pts,accuracy:Math.round(100*hits/(i+1)),p}
 });
 return {trend,streak,pts,hits};
}
export const preview:PickRow[]=[null,10,10,10,3,10,3,3,10,3,10,0].map((points,i)=>({
 matchId:["demo","eng-nz","sa-pak"][i%3],cycle:1,innings:1,over:13-i,points,
 bucket:["HIGH","MEDIUM","LOW"][i%3],actualRuns:[0,8,3,14,12,4,8,3,5,9,7,14][i]
}));
