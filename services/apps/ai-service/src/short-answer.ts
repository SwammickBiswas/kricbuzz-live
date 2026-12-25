import type { Game } from './gemini';

export function shortAnswer(
  s: Game & { oversLimit?: number },
  question: string,
): string | undefined {
  const q = question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(please |what is |whats |tell me |show me )/, '')
    .replace(/ (right now|now|please|pls)$/, '');
  const i = s.innings,
    b = i.legalBalls,
    r = i.runs;
  const team = i.battingTeam,
    total = (s.oversLimit ?? 0) * 6;
  const left = Math.max(0, total - b),
    wickets = 10 - i.wickets;
  const rate = b ? ((6 * r) / b).toFixed(2) : undefined;
  const n = (v: number, unit: string) => v + ' ' + unit + (v === 1 ? '' : 's');
  const score =
    team +
    ' ' +
    r +
    '/' +
    i.wickets +
    ' (' +
    Math.floor(b / 6) +
    '.' +
    (b % 6) +
    ' overs)';
  if (
    /^(current |live |the )?(score|scoreboard|runs|how many runs|how much run[s]?)$/.test(
      q,
    )
  )
    return score + (s.result ? ' · ' + s.result : '');
  if (/^(crr|rr|run ?rate|current run ?rate)$/.test(q))
    return rate
      ? team + ' are scoring ' + rate + ' runs per over.'
      : 'No legal balls yet. ' + score;
  if (!total) return;
  const chase =
    /^(rrr|req rr|required (rr|run ?rate)|target|chase|need|needed|required|how many more|to win|runs? to win|runs? left|how many runs? left|how much more|(?:(?:how (?:much|many) )?(?:more )?runs? (?:are )?(?:required|needed|need)|(?:how (?:many|much) )?(?:need|needed|required)(?: runs?)?)(?: to win)?)$/.test(
      q,
    );
  const projection =
    /^(prediction|predict|predict score|projected|projection|(?:predicted |projected |expected |estimated )?(?:final )?score(?: prediction)?|par score estimate)$/.test(
      q,
    ) ||
    (/\b(predicted|projected|expected|estimate|predict) .{0,15}score\b/.test(
      q,
    ) &&
      /\b(current run rate|at this rate)\b/.test(q));
  const balls = /^(how many )?(balls?|overs?)( left| remaining)?$/.test(q);
  const winner =
    /^(winner|winning|who is winning|who will win|who won|result|win probability)$/.test(
      q,
    );
  if (!(chase || projection || balls || winner)) return;
  if (s.phase === 'FINISHED') return 'Match over. ' + (s.result || score);
  if (s.phase === 'BREAK')
    return (
      'Innings break. ' +
      team +
      ' made ' +
      r +
      ', so the chasing side needs ' +
      (r + 1) +
      ' from ' +
      total +
      ' balls.'
    );
  if (balls)
    return (
      n(left, 'ball') +
      ' left in this innings (' +
      Math.floor(left / 6) +
      ' overs and ' +
      n(left % 6, 'ball') +
      ').'
    );
  if (i.number === 2 && i.target != null) {
    const need = Math.max(0, i.target - r);
    if (!need) return team + ' reached the target of ' + i.target + '.';
    const req = left
      ? ' Required rate ' + ((6 * need) / left).toFixed(2) + ' per over.'
      : '';
    return (
      'Target ' +
      i.target +
      '. ' +
      team +
      ' need ' +
      n(need, 'run') +
      ' from ' +
      n(left, 'ball') +
      ' with ' +
      n(wickets, 'wicket') +
      ' in hand.' +
      req +
      ((projection || winner) && rate
        ? ' Current rate ' + rate + ' per over.'
        : '')
    );
  }
  if (i.number !== 1) return;
  if (chase)
    return (
      'No target yet. ' +
      team +
      ' are batting first at ' +
      r +
      '/' +
      i.wickets +
      ' with ' +
      n(left, 'ball') +
      ' left. The other side will need one more than the final total.'
    );
  if (winner) return 'Too early to call the winner. ' + score + '.';
  if (!rate)
    return 'No legal balls yet. A run-rate projection needs at least one.';
  return (
    team +
    ' project to about ' +
    Math.round((r * total) / b) +
    ' at ' +
    rate +
    ' runs per over, with ' +
    n(wickets, 'wicket') +
    ' in hand. This assumes the same scoring pace through ' +
    s.oversLimit +
    ' overs.'
  );
}
