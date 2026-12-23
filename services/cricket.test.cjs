const test = require('node:test'),
  a = require('node:assert/strict');
const {
  start,
  chase,
  deliver,
  restart,
  score,
  stats,
} = require('./.cricket-build/engine');
const { keys, ScoreCache } = require('./.cricket-build/cache');
const team = (name) => {
  const players = Array.from({ length: 11 }, (_, i) => name + i);
  return { name, players, bowlers: players.slice(6) };
};
const fresh = (n = 20, id = 'demo') => start(id, team('IND'), team('AUS'), n);
const play = (s, ...ds) => ds.reduce((x, d) => deliver(x, d).state, s);
const dots = (n) => Array.from({ length: n }, () => ({}));
test('immutable state and odd runs', () => {
  const s = fresh(),
    r = deliver(s, { batRuns: 1 });
  a.equal(s.seq, 0);
  a.equal(r.state.innings.striker, 1);
  a.equal(r.ball.strikerId, 'IND0');
});
test('wide, free hit carried through another wide', () => {
  const s = play(fresh(), { noBalls: 1, batRuns: 4 }, { wides: 1 });
  a.equal(s.innings.legalBalls, 0);
  a.equal(s.innings.runs, 6);
  a.ok(s.innings.freeHit);
  a.throws(() => deliver(s, { dismissal: 'CAUGHT' }));
  a.equal(play(s, {}).innings.freeHit, false);
});
test('extras and bowling figures', () => {
  const s = play(
    fresh(),
    { byes: 2 },
    { legByes: 1 },
    { noBalls: 1, byes: 2 },
    { wides: 2 },
  );
  a.equal(s.innings.runs, 8);
  a.equal(s.innings.bowlers[0].runs, 3);
  a.equal(stats(s.innings).bowlers[0].economy, 9);
});
test('strike swaps twice on sixth ball single', () => {
  const s = play(fresh(), ...dots(5), { batRuns: 1 });
  a.equal(s.innings.striker, 0);
  a.equal(deliver(s, {}).ball.bowlerId, 'AUS7');
  a.equal(score(s).overs, '1.0');
});
test('last ball wicket', () => {
  const s = play(fresh(), ...dots(5), { dismissal: 'BOWLED' });
  a.equal(s.innings.striker, 1);
  a.equal(s.innings.partner, 2);
  a.equal(s.innings.bowlers[0].wickets, 1);
});
test('non-striker run out after crossing', () => {
  const i = play(fresh(), {
    dismissal: 'RUN_OUT',
    out: 'partner',
    crossed: true,
  }).innings;
  a.equal(i.striker, 2);
  a.equal(i.partner, 0);
  a.equal(i.bowlers[0].wickets, 0);
});
test('wide stumping, no legal ball, prediction window locks once', () => {
  const r = deliver(fresh(), { wides: 1, dismissal: 'STUMPED' });
  a.ok(r.event.opening);
  a.equal(r.state.innings.wickets, 1);
  a.equal(deliver(r.state, {}).event.opening, false);
});
test('invalid events rejected', () => {
  for (const d of [
    { batRuns: -1 },
    { wides: 1, noBalls: 1 },
    { batRuns: 1, byes: 2 },
    { noBalls: 1, dismissal: 'LBW' },
    { runs: 5 },
    { wides: 1, dismissal: 'CAUGHT' },
  ])
    a.throws(() => deliver(fresh(), d));
});
test('all out and winning chase', () => {
  const s = play(fresh(), ...Array(10).fill({ dismissal: 'CAUGHT' }));
  a.equal(s.phase, 'BREAK');
  a.throws(() => deliver(s, {}));
  const second = chase(s);
  a.throws(() => deliver(second, { noBalls: 1, batRuns: 6 }));
  const win = play(second, { wides: 1 });
  a.equal(win.phase, 'FINISHED');
  a.equal(win.innings.legalBalls, 0);
  const next = restart(win);
  a.equal(next.cycle, 2);
  a.equal(deliver(next, {}).event.seq, 12);
});
test('tie and run win', () => {
  const second = chase(play(fresh(1), { batRuns: 4 }, ...dots(5)));
  a.equal(score(second).requiredRate, 5);
  a.equal(play(second, { batRuns: 4 }, ...dots(5)).result, 'Tie');
  a.match(play(second, ...dots(6)).result, /4 run/);
});
test('120 legal balls and batting stats', () => {
  const s = play(fresh(), { batRuns: 6 }, ...dots(119));
  a.equal(s.phase, 'BREAK');
  a.equal(s.innings.bowlers[0].balls, 24);
  a.equal(stats(s.innings).batters[0].strikeRate, 10);
  a.equal(s.innings.batters[0].sixes, 1);
});
test(
  'Redis race, replay gap, pubsub, bounded history and recovery',
  { timeout: 15000 },
  async () => {
    const Redis = require('ioredis'),
      id = 'check-' + require('node:crypto').randomUUID(),
      k = keys(id);
    const r = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
        retryStrategy: () => null,
      }),
      sub = r.duplicate();
    const cache = new ScoreCache(r),
      seen = [];
    try {
      sub.on('message', (_, m) => seen.push(JSON.parse(m).seq));
      await sub.subscribe(k.channel);
      const one = deliver(fresh(20, id), { batRuns: 6 }),
        two = deliver(one.state, { wides: 1 });
      a.equal(await cache.publishCommitted(two), 'gap');
      a.deepEqual(
        (
          await Promise.all([
            cache.publishCommitted(one),
            cache.publishCommitted(one),
          ])
        ).sort(),
        ['published', 'stale'],
      );
      a.equal(await cache.publishCommitted(two), 'published');
      a.equal(await cache.restoreCommitted(one.state), false);
      let s = two.state;
      for (let n = 0; n < 30; n++) {
        const t = deliver(s, {});
        await cache.publishCommitted(t);
        s = t.state;
      }
      a.deepEqual(await cache.read(id), s);
      a.equal((await cache.recent(id))[0].seq, 3);
      for (let n = 0; n < 40 && seen.length < 32; n++)
        await new Promise((resolve) => setTimeout(resolve, 25));
      a.deepEqual(
        seen,
        Array.from({ length: 32 }, (_, i) => i + 1),
      );
      await r.del(k.state, k.seq, k.recent);
      a.equal(await cache.restoreCommitted(s), true);
      a.equal(await cache.publishCommitted(deliver(s, {})), 'published');
    } finally {
      if (r.status === 'ready') await r.del(k.state, k.seq, k.recent);
      sub.disconnect();
      r.disconnect();
    }
  },
);
