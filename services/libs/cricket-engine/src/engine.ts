export type Team = { name: string; players: string[]; bowlers: string[] };
export type Dismissal =
  'BOWLED' | 'CAUGHT' | 'LBW' | 'STUMPED' | 'HIT_WICKET' | 'RUN_OUT';
export interface Delivery {
  batRuns?: number;
  wides?: number;
  noBalls?: number;
  byes?: number;
  legByes?: number;
  dismissal?: Dismissal;
  out?: 'striker' | 'partner';
  /** Exchange ends during the unfinished run, after completed runs. */
  crossed?: boolean;
}
const batter = (id: string) => ({
  id,
  runs: 0,
  balls: 0,
  fours: 0,
  sixes: 0,
  out: null as Dismissal | null,
});
const bowler = (id: string) => ({ id, runs: 0, balls: 0, wickets: 0 });
function innings(n: 1 | 2, bat: Team, field: Team, target: number | null) {
  return {
    number: n,
    battingTeam: bat.name,
    target,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    freeHit: false,
    batters: bat.players.map(batter),
    bowlers: field.bowlers.map(bowler),
    striker: 0,
    partner: 1,
    overRuns: 0,
    deliveries: 0,
  };
}
export type Innings = ReturnType<typeof innings>;
export interface MatchState {
  matchId: string;
  cycle: number;
  seq: number;
  oversLimit: number;
  teams: [Team, Team];
  phase: 'LIVE' | 'BREAK' | 'FINISHED';
  innings: Innings;
  first: Innings | null;
  result: string | null;
}
function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new Error(msg);
}
export function start(
  matchId: string,
  first: Team,
  second: Team,
  oversLimit = 20,
  cycle = 1,
  seq = 0,
): MatchState {
  check(/^[\w-]{1,64}$/.test(matchId), 'Invalid match ID');
  check(
    Number.isInteger(oversLimit) && oversLimit >= 1 && oversLimit <= 20,
    'Overs must be 1–20',
  );
  check(
    Number.isSafeInteger(seq) &&
      seq >= 0 &&
      Number.isSafeInteger(cycle) &&
      cycle > 0,
    'Invalid counters',
  );
  check(
    first.name !== second.name &&
      new Set([...first.players, ...second.players]).size === 22,
    'Use distinct teams and player IDs',
  );
  for (const t of [first, second]) {
    check(
      t.name.trim() &&
        t.players.length === 11 &&
        t.players.every((id) => typeof id === 'string' && id.trim()),
      'Need 11 player IDs',
    );
    check(
      t.bowlers.length >= 5 &&
        new Set(t.bowlers).size === t.bowlers.length &&
        t.bowlers.every((id) => t.players.includes(id)),
      'Need at least five distinct eligible bowlers',
    );
  }
  return structuredClone({
    matchId,
    cycle,
    seq,
    oversLimit,
    teams: [first, second],
    phase: 'LIVE',
    innings: innings(1, first, second, null),
    first: null,
    result: null,
  });
}
export function chase(s: MatchState): MatchState {
  check(s.phase === 'BREAK', 'First innings still active or already chased');
  return {
    ...structuredClone(s),
    first: structuredClone(s.innings),
    innings: innings(2, s.teams[1], s.teams[0], s.innings.runs + 1),
    phase: 'LIVE',
  };
}
export function restart(s: MatchState) {
  check(s.phase === 'FINISHED', 'Match still active');
  return start(s.matchId, ...s.teams, s.oversLimit, s.cycle + 1, s.seq);
}
export const overs = (balls: number) =>
  Math.floor(balls / 6) + '.' + (balls % 6);
function rate(runs: number, balls: number, unit: number) {
  return balls ? Number(((runs * unit) / balls).toFixed(2)) : 0;
}
export function score(s: MatchState) {
  const i = s.innings,
    remaining = s.oversLimit * 6 - i.legalBalls;
  const needed = i.target === null ? null : Math.max(0, i.target - i.runs);
  return {
    runs: i.runs,
    wickets: i.wickets,
    overs: overs(i.legalBalls),
    legalBalls: i.legalBalls,
    runRate: rate(i.runs, i.legalBalls, 6),
    target: i.target,
    needed,
    remaining,
    requiredRate:
      needed !== null && s.phase === 'LIVE' ? rate(needed, remaining, 6) : null,
    freeHit: s.phase === 'LIVE' && i.freeHit,
    phase: s.phase,
    result: s.result,
  };
}
export function stats(i: Innings) {
  return {
    batters: i.batters.map((b) => ({
      ...b,
      strikeRate: rate(b.runs, b.balls, 100),
    })),
    bowlers: i.bowlers.map((b) => ({
      ...b,
      overs: overs(b.balls),
      economy: rate(b.runs, b.balls, 6),
    })),
  };
}
export function deliver(previous: MatchState, d: Delivery) {
  check(previous.phase === 'LIVE', 'Innings closed');
  check(previous.seq < Number.MAX_SAFE_INTEGER, 'Sequence exhausted');
  const state = structuredClone(previous),
    i = state.innings;
  const {
    batRuns = 0,
    wides = 0,
    noBalls = 0,
    byes = 0,
    legByes = 0,
    dismissal,
    out = 'striker',
    crossed = false,
  } = d;
  check(
    Object.keys(d).every((k) =>
      [
        'batRuns',
        'wides',
        'noBalls',
        'byes',
        'legByes',
        'dismissal',
        'out',
        'crossed',
      ].includes(k),
    ),
    'Unknown delivery field',
  );
  check(
    [batRuns, wides, noBalls, byes, legByes].every(
      (n) => Number.isInteger(n) && n >= 0,
    ) &&
      batRuns <= 6 &&
      wides <= 5 &&
      noBalls <= 1 &&
      byes <= 4 &&
      legByes <= 4,
    'Invalid runs',
  );
  check(
    [batRuns, wides, byes, legByes].filter(Boolean).length <= 1 &&
      !(noBalls && wides),
    'Conflicting extras',
  );
  check(
    dismissal === undefined ||
      ['BOWLED', 'CAUGHT', 'LBW', 'STUMPED', 'HIT_WICKET', 'RUN_OUT'].includes(
        dismissal,
      ),
    'Unknown dismissal',
  );
  check(
    typeof crossed === 'boolean' && ['striker', 'partner'].includes(out),
    'Invalid ends',
  );
  check(
    dismissal === 'RUN_OUT' || (!crossed && out === 'striker'),
    'Only run outs support crossed or partner',
  );
  const legal = !wides && !noBalls;
  const completed = batRuns + byes + legByes + Math.max(0, wides - 1);
  const runs = batRuns + wides + noBalls + byes + legByes;
  if (dismissal && dismissal !== 'RUN_OUT') {
    check(
      !i.freeHit && !noBalls,
      'Only run out supported on free hit or no ball',
    );
    check(
      !completed && (!wides || ['STUMPED', 'HIT_WICKET'].includes(dismissal)),
      'Invalid wicket',
    );
  }
  check(
    !(dismissal === 'RUN_OUT' && (batRuns === 4 || batRuns === 6)),
    'Boundary cannot be a run out',
  );
  if (i.target !== null && i.runs + runs >= i.target) {
    check(!dismissal, 'Win precedes dismissal');
    check(
      i.runs + (noBalls || Number(wides > 0)) < i.target || !completed,
      'Penalty already wins match',
    );
    check(
      i.runs + runs === i.target ||
        [4, 6].includes(batRuns) ||
        byes === 4 ||
        legByes === 4 ||
        wides === 5,
      'Stop running at target',
    );
  }
  const over = Math.floor(i.legalBalls / 6) + 1,
    opening = i.deliveries === 0;
  const b = i.batters[i.striker],
    p = i.batters[i.partner],
    f = i.bowlers[(over - 1) % i.bowlers.length];
  const dismissed = dismissal ? (out === 'partner' ? p : b) : null;
  const wasFreeHit = i.freeHit;
  i.runs += runs;
  i.overRuns += runs;
  i.deliveries++;
  i.extras.wides += wides;
  i.extras.noBalls += noBalls;
  i.extras.byes += byes;
  i.extras.legByes += legByes;
  b.runs += batRuns;
  if (!wides) b.balls++;
  if (batRuns === 4) b.fours++;
  if (batRuns === 6) b.sixes++;
  f.runs += batRuns + wides + noBalls;
  if (legal) {
    i.legalBalls++;
    f.balls++;
  }
  i.freeHit = !!noBalls || (!!wides && wasFreeHit);
  const swap = () => {
    [i.striker, i.partner] = [i.partner, i.striker];
  };
  if ((completed + Number(crossed)) % 2) swap();
  if (dismissed && dismissal) {
    dismissed.out = dismissal;
    i.wickets++;
    if (dismissal !== 'RUN_OUT') f.wickets++;
    if (i.wickets < 10) {
      if (i.batters[i.striker] === dismissed) i.striker = i.wickets + 1;
      else i.partner = i.wickets + 1;
    }
  }
  const overComplete = legal && i.legalBalls % 6 === 0,
    overRuns = i.overRuns;
  const won = i.target !== null && i.runs >= i.target;
  const inningsComplete =
    won || i.wickets === 10 || i.legalBalls === state.oversLimit * 6;
  if (overComplete) {
    if (!inningsComplete) swap();
    i.overRuns = 0;
    i.deliveries = 0;
  }
  if (inningsComplete) {
    i.freeHit = false;
    if (i.number === 1) state.phase = 'BREAK';
    else {
      state.phase = 'FINISHED';
      const margin = state.first!.runs - i.runs;
      state.result = won
        ? state.teams[1].name +
          ' won by ' +
          (10 - i.wickets) +
          (i.wickets === 9 ? ' wicket' : ' wickets')
        : margin === 0
          ? 'Tie'
          : state.teams[0].name +
            ' won by ' +
            margin +
            (margin === 1 ? ' run' : ' runs');
    }
  }
  state.seq++;
  const ball = {
    matchId: state.matchId,
    cycle: state.cycle,
    seq: state.seq,
    innings: i.number,
    over,
    strikerId: b.id,
    partnerId: p.id,
    bowlerId: f.id,
    dismissedId: dismissed?.id ?? null,
    dismissal: dismissal ?? null,
    batRuns,
    wides,
    noBalls,
    byes,
    legByes,
    scoreAfter: score(state),
  };
  const event = {
    type: 'ball' as const,
    ...ball,
    cycleId: state.cycle,
    batter: b.id,
    bowler: f.id,
    runs,
    extras: runs - batRuns,
    isLegal: legal,
    isWicket: !!dismissal,
    wasFreeHit,
    opening,
    overComplete,
    overRuns,
    inningsComplete,
    matchComplete: state.phase === 'FINISHED',
    score: ball.scoreAfter,
  };
  return { state, ball, event };
}
export type Transition = ReturnType<typeof deliver>;
