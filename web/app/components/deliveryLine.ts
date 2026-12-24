type Ball = {
  seq: number; bowler: string; batter: string; runs: number; batRuns?: number;
  wides?: number; noBalls?: number; byes?: number; legByes?: number;
  dismissal?: string; dismissedId?: string; isWicket?: boolean; wasFreeHit?: boolean;
  score?: { runs: number; wickets: number; remaining: number; needed?: number | null;
    phase?: string; result?: string; freeHit?: boolean };
};

const outs: Record<string, string> = {
  BOWLED: "Bowled! The stumps are hit.", CAUGHT: "Caught! The batter has to go.",
  LBW: "Out lbw!", STUMPED: "Stumped! Short of the crease.",
  HIT_WICKET: "Out hit wicket!", RUN_OUT: "Run out!"
};

export function deliveryLine(b: Ball, supplied?: string) {
  const s = b.score;
  const text = supplied?.trim() || "";
  const prefix = b.bowler + " to " + b.batter + " · ";
  const pick = (...lines: string[]) => lines[b.seq % lines.length];
  const count = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
  const parts: string[] = [];
  if (b.isWicket || b.dismissal) {
    parts.push(b.dismissal === "RUN_OUT" && b.dismissedId
      ? b.dismissedId + " is run out!" : outs[b.dismissal || ""] || "Wicket!");
  }
  if (b.wides) parts.push(b.wides === 1 ? "Wide." : count(b.wides,"wide") + ".");
  if (b.noBalls) parts.push("No-ball.");
  if (b.byes) parts.push(count(b.byes,"bye") + ".");
  if (b.legByes) parts.push(count(b.legByes,"leg bye") + ".");
  const bat = b.batRuns ?? (parts.length ? 0 : b.runs);
  if (bat === 6) parts.push(pick("Six! Over the rope.", "All the way for six!"));
  else if (bat === 4) parts.push(pick("Four! Away to the boundary.", "Finds the rope for four!", "Four more!"));
  else if (bat === 1) parts.push(pick("They take a single.", "One more to the total.", "Just the single."));
  else if (bat === 2) parts.push(pick("Back for a second.", "They pick up two."));
  else if (bat > 0) parts.push(count(bat,"run") + ".");
  if (!parts.length) parts.push(pick("No run.", "A dot ball.", "No addition to the score."));
  if (b.wasFreeHit) parts.unshift("Free hit.");
  if (s?.freeHit) parts.push("Free hit coming up.");
  if (s?.result) parts.push(s.result === "Tie" ? "Match tied." : s.result + ".");
  else if (s?.phase === "BREAK") parts.push("Innings over. The target is " + (s.runs + 1) + ".");
  else if (s && s.needed != null && s.needed > 0 && s.remaining > 0 &&
           (s.remaining <= 12 || s.remaining % 6 === 0 || bat >= 4 || b.isWicket)) {
    parts.push(count(s.needed,"run") + " needed from " + count(s.remaining,"ball") + ".");
  } else if (s && (b.isWicket || (s.remaining % 6 === 0 && !b.wides && !b.noBalls))) {
    parts.push("Score now " + s.runs + "/" + s.wickets + ".");
  }
  return text && !text.startsWith(prefix) ? text : parts.join(" ");
}
