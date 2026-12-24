const code =
  "import type { Game } from './gemini';\n\nexport function shortAnswer(s: Game & {oversLimit?:number}, question:string): string | undefined {\n  const q = question.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()\n    .replace(/^(please |what is |whats |tell me |show me )/,'')\n    .replace(/ (right now|now|please|pls)$/,'');\n  const i=s.innings, b=i.legalBalls, r=i.runs;\n  const team=i.battingTeam, total=(s.oversLimit ?? 0)*6;\n  const left=Math.max(0,total-b), wickets=10-i.wickets;\n  const rate=b ? (6*r/b).toFixed(2) : undefined;\n  const n=(v:number,unit:string)=>v+' '+unit+(v===1?'':'s');\n  const score=team+' '+r+'/'+i.wickets+' ('+Math.floor(b/6)+'.'+b%6+' overs)';\n  if (/^(current |live |the )?(score|scoreboard|runs|how many runs|how much run[s]?)$/.test(q))\n    return score+(s.result?' \u00b7 '+s.result:'');\n  if (/^(crr|rr|run ?rate|current run ?rate)$/.test(q))\n    return rate ? team+' are scoring '+rate+' runs per over.' : 'No legal balls yet. '+score;\n  if (!total) return;\n  const chase=/^(rrr|req rr|required (rr|run ?rate)|target|chase|need|needed|required|how many more|to win|runs? to win|runs? left|how many runs? left|how much more|(?:(?:how (?:much|many) )?(?:more )?runs? (?:are )?(?:required|needed|need)|(?:how (?:many|much) )?(?:need|needed|required)(?: runs?)?)(?: to win)?)$/.test(q);\n  const projection=/^(prediction|predict|predict score|projected|projection|(?:predicted |projected |expected |estimated )?(?:final )?score(?: prediction)?|par score estimate)$/.test(q)\n    || /\\b(predicted|projected|expected|estimate|predict) .{0,15}score\\b/.test(q) && /\\b(current run rate|at this rate)\\b/.test(q);\n  const balls=/^(how many )?(balls?|overs?)( left| remaining)?$/.test(q);\n  const winner=/^(winner|winning|who is winning|who will win|who won|result|win probability)$/.test(q);\n  if (!(chase || projection || balls || winner)) return;\n  if (s.phase==='FINISHED') return 'Match over. '+(s.result || score);\n  if (s.phase==='BREAK') return 'Innings break. '+team+' made '+r+', so the chasing side needs '+(r+1)+' from '+total+' balls.';\n  if (balls) return n(left,'ball')+' left in this innings ('+Math.floor(left/6)+' overs and '+n(left%6,'ball')+').';\n  if (i.number===2 && i.target != null) {\n    const need=Math.max(0,i.target-r);\n    if(!need) return team+' reached the target of '+i.target+'.';\n    const req=left ? ' Required rate '+(6*need/left).toFixed(2)+' per over.' : '';\n    return 'Target '+i.target+'. '+team+' need '+n(need,'run')+' from '+n(left,'ball')+' with '+n(wickets,'wicket')+' in hand.'+req+\n      ((projection||winner)&&rate?' Current rate '+rate+' per over.':'');\n  }\n  if (i.number!==1) return;\n  if(chase) return 'No target yet. '+team+' are batting first at '+r+'/'+i.wickets+' with '+n(left,'ball')+' left. The other side will need one more than the final total.';\n  if(winner) return 'Too early to call the winner. '+score+'.';\n  if (!rate) return 'No legal balls yet. A run-rate projection needs at least one.';\n  return team+' project to about '+Math.round(r*total/b)+' at '+rate+' runs per over, with '+n(wickets,'wicket')+' in hand. This assumes the same scoring pace through '+s.oversLimit+' overs.';\n}\n";
const fs = require("node:fs"),
  path = require("node:path");
const base = fs.existsSync("services/apps/ai-service")
  ? "services/apps/ai-service/src"
  : "apps/ai-service/src";
const main = path.join(base, "main.ts"),
  helper = path.join(base, "short-answer.ts");
const src = fs.readFileSync(main, "utf8");
if (src.includes("shortAnswer") || fs.existsSync(helper))
  throw Error("Already installed or file conflict");
const pattern =
  /const result = await this\.write\(\s*['"]Answer this question about the current match[^;]*?\);/g;
const hits = src.match(pattern);
if (hits?.length !== 1 || !hits[0].includes("Local score update only"))
  throw Error("Unexpected main.ts. No files changed.");
const updated =
  "import { shortAnswer } from './short-answer';\n" +
  src
    .replace(
      hits[0],
      "const direct = shortAnswer(s, q);\n    const result = direct ? {text: direct, source: 'local'} : " +
        hits[0]
          .slice("const result = ".length)
          .replace(
            "Answer this question about the current match, using player figures where relevant",
            "Interpret short cricket questions in the context of this match. Give a direct answer using supplied figures. If ambiguous ask one short clarifying question.",
          ),
    )
    .replace("ai:v1:answer:", "ai:v2:answer:");
fs.writeFileSync(helper, code, { flag: "wx" });
fs.writeFileSync(main, updated);
console.log("Updated " + main + " and added " + helper);
