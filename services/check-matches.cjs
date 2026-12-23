const assert = require('node:assert/strict');
const base = 'http://localhost:4000/api/matches';
async function call(path, status = 200, method = 'GET') {
  const r = await fetch(base + path, { method });
  const body = await r.json();
  assert.equal(r.status, status, JSON.stringify(body).slice(0, 200));
  console.log('PASS', method, base + path, status);
  return body;
}
async function run() {
  const { matches } = await call('');
  assert(
    matches.some((m) => m.id === 'demo'),
    'No demo. Enable the match loop.',
  );
  const m = await call('/demo');
  const card = await call('/demo/scorecard');
  assert(card.scorecard.length >= 1);
  const since = Math.max(0, m.lastSeq - 5);
  const { balls } = await call('/demo/balls?since=' + since);
  assert(balls.length >= m.lastSeq - since);
  balls.forEach((b, i) => assert.equal(b.seq, since + i + 1));
  await call('/demo/balls?since=-1', 400);
  await call('/demo/simulate', 401, 'POST');
  console.log('PASS ordered replay. Last observed score:', m.score);
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
