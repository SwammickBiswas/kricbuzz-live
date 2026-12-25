const helper =
  "function bowlingAnswer(s: Snapshot, text: string): string | undefined {\n  const query = text.toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()\n    .replace(/^(?:please |tell me |show me )/, '')\n    .replace(/ (?:right now|now|currently|please|pls)$/, '');\n  const current = /^(?:who(?:s| is)? (?:currently )?bowling(?: this over)?|who(?:s| is)? (?:the )?(?:current )?bowler|(?:current )?bowler(?: name| stats)?|bowling|who bowls this over)$/.test(query);\n  const next = /^(?:next bowler|who bowls next|who will bowl (?:the )?next over|who(?:s| is)? bowling next)$/.test(query);\n  const best = /^(?:who(?:s| is)? (?:the )?)?(?:best bowler|top bowler|leading wicket taker|most wickets)$/.test(query);\n  if (!current && !next && !best) return;\n  if (!best && s.phase !== 'LIVE')\n    return s.phase === 'BREAK' ? 'Innings break. Nobody is bowling.' : 'Match over. Nobody is bowling.';\n  const i = s.innings;\n  const order = i.bowlers as {id:string; wickets:number; balls:number; runs:number}[] | undefined;\n  if (!order?.length) return 'Bowling figures are unavailable for this innings.';\n  const figures = (p: NonNullable<typeof order>[number]) => p.id+' \u00b7 '+p.wickets+'/'+p.runs+' in '+Math.floor(p.balls/6)+'.'+p.balls%6+' overs';\n  if (best) {\n    const played = order.filter(p => p.balls || p.runs || p.wickets);\n    if (!played.length) return 'No bowling figures yet.';\n    const max = Math.max(...played.map(p => p.wickets));\n    if (!max) return 'No bowler has taken a wicket this innings.';\n    return 'Most wickets this innings \u00b7 '+played.filter(p => p.wickets === max).map(figures).join(', ');\n  }\n  // Same legal-ball rotation as the match service, including wides and no-balls.\n  const over = Math.floor(i.legalBalls / 6) + (next ? 1 : 0);\n  if (s.oversLimit && over >= s.oversLimit) return 'No further overs scheduled this innings.';\n  const player = order[over % order.length];\n  if (next) return player.id+' is scheduled for over '+(over+1)+' if the innings continues.';\n  return player.id+' is bowling over '+(over+1)+'. Figures: '+player.wickets+'/'+player.runs+\n    ' in '+Math.floor(player.balls/6)+'.'+player.balls%6+' overs.';\n}\n";
const fs = require("node:fs");
const file =
  (fs.existsSync("services/apps/ai-service") ? "services/" : "") +
  "apps/ai-service/src/conversation.ts";
const source = fs.readFileSync(file, "utf8");
const anchor =
  /export function answerLive\(\s*s:\s*Snapshot,\s*topic:\s*string,\s*refresh:\s*boolean,?\s*\)\s*\{/g;
if (source.includes("function bowlingAnswer(")) {
  console.log("Already installed");
  process.exit(0);
}
if (source.match(anchor)?.length !== 1)
  throw Error("Unexpected conversation.ts. No changes written.");
const nl = source.includes("\r\n") ? "\r\n" : "\n";
const changed = source.replace(
  anchor,
  (match) =>
    helper.replaceAll("\n", nl) +
    nl +
    match +
    nl +
    "  const bowlingReply = bowlingAnswer(s, topic);" +
    nl +
    "  if (bowlingReply) return bowlingReply;",
);
fs.writeFileSync(file, changed);
console.log("Updated " + file);
