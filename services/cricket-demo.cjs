const Redis = require('ioredis');
const {
  start,
  deliver,
  chase,
  restart,
  stats,
} = require('./.cricket-build/engine');
const { ScoreCache, keys } = require('./.cricket-build/cache');
const team = (name) => {
  const players = Array.from({ length: 11 }, (_, i) => name + '-' + (i + 1));
  return { name, players, bowlers: players.slice(6) };
};
async function run() {
  const client = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379', {
    retryStrategy: () => null,
  });
  const cache = new ScoreCache(client),
    id = 'practice-' + Date.now(),
    k = keys(id);
  try {
    let s = start(id, team('IND'), team('AUS'), 1);
    console.log('RedisInsight:', k.state);
    for (const d of [
      { batRuns: 4 },
      { wides: 1 },
      { batRuns: 1 },
      { noBalls: 1 },
      { batRuns: 6 },
      {},
      { dismissal: 'BOWLED' },
      { batRuns: 2 },
      { batRuns: 6 },
      { batRuns: 4 },
      { batRuns: 6 },
    ]) {
      if (s.phase === 'BREAK') s = chase(s);
      const step = deliver(s, d);
      if ((await cache.publishCommitted(step)) !== 'published')
        throw Error('Unexpected sequence');
      for (const key of [k.seq, k.state, k.recent])
        await client.expire(key, 900);
      s = await cache.read(id);
      const i = s.innings;
      console.log(
        '#' + s.seq,
        i.battingTeam,
        i.runs + '/' + i.wickets,
        step.event.score.overs,
        'overs',
        i.freeHit ? 'Free hit next' : '',
      );
      if (s.phase === 'FINISHED') break;
      if (!process.argv.includes('--fast'))
        await new Promise((resolve) => setTimeout(resolve, 1500));
    }
    console.log(
      s.result,
      '•',
      (await cache.recent(id)).length,
      'events. Practice data expires in 15 minutes.',
    );
    if (s.phase !== 'FINISHED') throw Error('Demo did not finish');
  } finally {
    client.disconnect();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
