const assert = require('node:assert/strict');
const WS = global.WebSocket || require('ws');
const api = 'http://localhost:4000/api/';
const ids =
  process.argv.length > 2
    ? process.argv.slice(2)
    : ['demo', 'eng-nz', 'sa-pak'];
async function read(path, expected = 200) {
  const r = await fetch(api + path, { signal: AbortSignal.timeout(15000) });
  assert.equal(r.status, expected, path + ' returned ' + r.status);
  return expected === 200 ? r.json() : null;
}
async function watch(id) {
  const m = await read('matches/' + encodeURIComponent(id));
  let seq = m.lastSeq;
  assert(Number.isInteger(seq));
  console.log(id, seq, m.score);
  await new Promise((resolve, reject) => {
    const ws = new WS(
      'ws://localhost:4000/ws?' +
        new URLSearchParams({ matchId: id, since: seq }),
    );
    let count = 0;
    const timer = setTimeout(
      () => finish(Error(id + ' timed out. Check scheduling and pause state.')),
      110000,
    );
    function finish(err) {
      clearTimeout(timer);
      ws.onclose = null;
      ws.close();
      err ? reject(err) : resolve();
    }
    ws.onerror = () => finish(Error(id + ' socket error'));
    ws.onclose = () => finish(Error(id + ' disconnected'));
    ws.onmessage = (e) => {
      try {
        const f = JSON.parse(e.data);
        if (f.type !== 'ball') return;
        assert.equal(f.matchId, id, 'Unexpected or missing matchId in ' + id);
        assert.equal(f.seq, seq + 1, id + ' out of order');
        seq = f.seq;
        if (++count === 2) {
          console.log('PASS', id, 'through', seq);
          finish();
        }
      } catch (err) {
        finish(err);
      }
    };
  });
}
(async () => {
  await read('simulations', 401);
  await read('matches');
  await Promise.all(ids.map(watch));
  console.log('PASS anonymous admin rejection and ordered room samples');
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
