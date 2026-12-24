const assert = require('node:assert/strict');
const WS = require('ws');
async function run() {
  const base = 'http://localhost:4000/api/matches/demo';
  const get = async (path, method = 'GET') =>
    fetch(base + path, { method, signal: AbortSignal.timeout(15000) });
  const res = await get('/ai/feed');
  assert.equal(res.status, 200);
  const feed = await res.json();
  console.log(
    'PASS feed',
    feed.cycle,
    feed.score,
    feed.configured ? feed.model : 'local',
  );
  for (const method of ['GET', 'POST'])
    assert.equal((await get('/ai/questions', method)).status, 401);
  console.log('PASS private questions require auth');
  const ws = new WS('ws://localhost:4000/ws?matchId=demo&since=' + feed.seq);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error('Timeout waiting for AI events')),
        180000,
      );
      const seen = new Set();
      ws.on('error', reject);
      ws.on('close', () => {
        clearTimeout(timer);
        reject(Error('Socket closed'));
      });
      ws.on('message', (raw) => {
        const x = JSON.parse(raw);
        if (
          !['ai.summary', 'ai.commentary'].includes(x.type) ||
          x.matchId !== 'demo' ||
          !x.text
        )
          return;
        if (!seen.has(x.type))
          console.log('PASS', x.type, x.source, x.seq, x.text);
        seen.add(x.type);
        if (seen.size === 2) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
  } finally {
    ws.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
