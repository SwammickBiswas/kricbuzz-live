// Cumulative probabilities of adding at most r runs before the innings ends.
// Keep in sync with draw() in match-service/live-match.ts and engine.ts.
// Uncapped totals give the same win/tie events as stopping at the target.
type Distribution = Float64Array;
const done = Float64Array.of(1);
const normal: Distribution[][] = [Array(11).fill(done)];
const free: Distribution[][] = [Array(11).fill(done)];

function cdf(d: Distribution, r: number): number {
  return r < 0 ? 0 : r >= d.length ? 1 : d[r];
}

function build(balls: number) {
  for (let b = normal.length; b <= balls; b++) {
    const row = [done], protectedRow = [done];
    for (let w = 1; w <= 10; w++) {
      const prev = normal[b-1][w], out = normal[b-1][w-1];
      // Beyond six per ball plus 40 extras the remaining tail is negligible.
      const plain = new Float64Array(6*b+41);
      const hit = new Float64Array(plain.length);
      for (let r = 0; r < plain.length; r++) {
        const runs = .32*cdf(prev,r-1) + .13*cdf(prev,r-2)
                   + .13*cdf(prev,r-4) + .06*cdf(prev,r-6);
        // A wide preserves free hit status. A no-ball always sets it.
        hit[r] = Math.min(1, runs + .30*cdf(prev,r) + .06*cdf(hit,r-1));
        plain[r] = Math.min(1, runs + .25*cdf(prev,r) + .05*cdf(out,r)
                     + .04*cdf(plain,r-1) + .02*cdf(hit,r-1));
      }
      row.push(plain);
      protectedRow.push(hit);
    }
    normal.push(row);
    free.push(protectedRow);
  }
}

export type MatchInput = {
  status: string; innings: number; oversLimit: number; teams: string[]; battingTeam: string;
  score: { runs: number; wickets: number; remaining: number; freeHit?: boolean; target?: number | null };
};

export function chances(m: MatchInput) {
  const s = m.score, limit = m.oversLimit*6, chasing = m.innings === 2;
  if (!s || ![1,2].includes(m.innings) || !Number.isInteger(m.oversLimit) ||
      limit < 6 || limit > 120 || ![s.runs,s.wickets,s.remaining].every(Number.isSafeInteger) ||
      s.runs < 0 || s.wickets < 0 || s.wickets > 10 || s.remaining < 0 || s.remaining > limit ||
      !['LIVE','BREAK','FINISHED'].includes(m.status) ||
      (chasing && (!Number.isSafeInteger(s.target) || Number(s.target)<1)) ||
      (!chasing && m.status === 'FINISHED')) return null;
  const other = m.teams.find(t => t !== m.battingTeam);
  if (!other) return null;
  const first = chasing ? other : m.battingTeam, second = chasing ? m.battingTeam : other;
  const balls = m.status === 'LIVE' ? s.remaining : 0;
  build(chasing ? balls : limit);
  const current = (s.freeHit ? free : normal)[balls][10-s.wickets];
  let a = 0, tie = 0;
  if (chasing) {
    const toTie = Number(s.target) - s.runs - 1;
    a = cdf(current,toTie-1);
    tie = cdf(current,toTie)-a;
  } else {
    const reply = normal[limit][10];
    for (let r=0; r<current.length; r++) {
      const weight = cdf(current,r)-cdf(current,r-1);
      const below = cdf(reply,s.runs+r-1);
      a += weight*below;
      tie += weight*(cdf(reply,s.runs+r)-below);
    }
  }
  const raw = [a,tie,1-a-tie].map(v => Math.max(0,Math.min(1,v)));
  // Largest-remainder rounding to keep the displayed total at 100%.
  const parts = raw.map(v => v*1000);
  const ticks = parts.map(Math.floor);
  const order = [0,1,2].sort((x,y) => (parts[y]-ticks[y])-(parts[x]-ticks[x]));
  for (const i of order.slice(0,1000-ticks[0]-ticks[1]-ticks[2])) ticks[i]++;
  return {first,second,percent:ticks.map(n => n/10)};
}
