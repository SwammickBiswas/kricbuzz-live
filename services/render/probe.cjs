const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:10000/api/';
async function run() {
  assert.equal(
    process.env.DATABASE_URL,
    'postgresql://postgres:disposable@db:5432/kb',
  );
  const post = {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  };
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(url + 'health')).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 1500));
  }
  assert.equal((await (await fetch(url + 'health')).json()).status, 'ok');
  assert.equal((await fetch(url + 'auth/me')).status, 401);
  assert.equal((await fetch(url + 'webhooks/clerk', post)).status, 400);
  console.log('Health and unsigned request checks passed');
  const r = await fetch(
    'http://127.0.0.1:4002/internal/matches/schedule/create',
    {
      ...post,
      headers: {
        ...post.headers,
        'x-match-key': process.env.MATCH_INTERNAL_KEY,
      },
      body: JSON.stringify({
        id: 'demo',
        teamA: 'IND',
        teamB: 'AUS',
        startAt: new Date().toISOString(),
        ballMs: 1500,
        windowMs: 5000,
        repeat: false,
      }),
    },
  );
  assert.ok(r.ok, 'Fixture HTTP ' + r.status);
  const ws = new (require('ws'))(
    'ws://127.0.0.1:10000/ws?matchId=demo&since=0',
  );
  let last;
  ws.on('error', fail);
  ws.on('message', (raw) => {
    const f = JSON.parse(raw.toString());
    if (f.type !== 'ball' || f.matchId !== 'demo') return;
    console.log('Ball', f.seq);
    if (last !== undefined) {
      assert.equal(f.seq, last + 1);
      try {
        console.log(
          'Container peak MiB including probe',
          Math.ceil(
            Number(
              require('fs').readFileSync('/sys/fs/cgroup/memory.peak', 'utf8'),
            ) / 1048576,
          ),
        );
      } catch {}
      console.log('PASS - live delivery');
      process.exit(0);
    }
    last = f.seq;
  });
  setTimeout(
    () => fail(Error('No two consecutive balls within 90 seconds')),
    90000,
  );
}
function fail(e) {
  console.error(e.message);
  process.exit(1);
}
setTimeout(() => fail(Error('Startup or request timeout')), 250000);
run().catch(fail);
