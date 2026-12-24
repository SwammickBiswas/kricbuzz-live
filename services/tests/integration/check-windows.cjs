const WS = require('ws');
const assert = require('node:assert/strict');
async function run() {
  const base = 'http://localhost:4000/api/matches/demo';
  const { lastSeq } = await (await fetch(base)).json();
  const ws = new WS('ws://localhost:4000/ws?matchId=demo&since=' + lastSeq);
  let opened,
    passed = false;
  const timer = setTimeout(() => {
    console.error(
      'No complete window observed. Check simulator, consumer and Redis.',
    );
    process.exitCode = 1;
    ws.terminate();
  }, 210000);
  ws.on('message', async (data) => {
    try {
      const x = JSON.parse(data);
      if (x.type === 'prediction.open') {
        assert(x.closesAt > x.serverNow);
        opened = x;
        console.log(
          'OPEN',
          x.cycle,
          x.innings,
          x.over,
          x.closesAt - x.serverNow,
          'ms left',
        );
        const r = await fetch(base + '/questions', {
          signal: AbortSignal.timeout(8000),
        });
        assert.equal(r.status, 200);
        const body = await r.json();
        if (body.seq === x.seq && body.serverNow < x.closesAt) {
          assert.equal(body.questions[0]?.closesAt, x.closesAt);
          console.log('PASS matching REST deadline');
        }
      }
      if (x.type === 'prediction.locked' && opened && x.seq === opened.seq) {
        assert.equal(x.closesAt, opened.closesAt);
        console.log('PASS prediction.open and prediction.locked', x.seq);
        passed = true;
        clearTimeout(timer);
        ws.close();
      }
    } catch (err) {
      console.error(err);
      process.exitCode = 1;
      clearTimeout(timer);
      ws.terminate();
    }
  });
  ws.on('error', (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
  ws.on('close', () => {
    if (!passed) process.exitCode = 1;
    clearTimeout(timer);
  });
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
