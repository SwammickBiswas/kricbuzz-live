const WS = require('ws');
const assert = require('node:assert/strict');
const base = 'http://localhost:4000/api/matches/demo';
const sockets = new Set();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failure;
async function wait(test) {
  for (let i = 0; i < 600; i++) {
    if (failure) throw failure;
    if (test()) return;
    await pause(50);
  }
  throw Error('Timeout. Check match loop, Redis, Kafka and gateway logs.');
}
function join(since) {
  let last = since;
  const received = new Map();
  const ws = new WS('ws://localhost:4000/ws?matchId=demo&since=' + since);
  sockets.add(ws);
  ws.on('error', (e) => (failure = e));
  ws.on('close', (code, reason) => {
    if (sockets.has(ws))
      failure = Error('Unexpected close ' + code + ' ' + reason);
  });
  ws.on('message', (raw) => {
    try {
      const event = JSON.parse(raw);
      if (event.type !== 'ball') return;
      assert.equal(event.matchId, 'demo');
      assert.equal(event.seq, last + 1);
      last = event.seq;
      received.set(last, performance.now());
    } catch (e) {
      failure = e;
    }
  });
  return {
    ws,
    received,
    get last() {
      return last;
    },
  };
}
async function run() {
  const res = await fetch(base, { signal: AbortSignal.timeout(15000) });
  assert.equal(res.status, 200, 'Match detail unavailable');
  const { lastSeq } = await res.json();
  assert(Number.isInteger(lastSeq));
  const clients = Array.from({ length: 50 }, () => join(lastSeq));
  await wait(() => clients.every((c) => c.ws.readyState === WS.OPEN));
  const first = Math.max(...clients.map((c) => c.last)) + 1;
  await wait(() => clients.every((c) => c.last >= first + 2));
  for (let n = first; n <= first + 2; n++) {
    const times = clients.map((c) => c.received.get(n));
    const spread = Math.max(...times) - Math.min(...times);
    console.log(
      'Ball',
      n,
      '50/50, first-to-last spread',
      spread.toFixed(1),
      'ms',
    );
  }
  const original = clients.pop();
  sockets.delete(original.ws);
  original.ws.close();
  await pause(150);
  const cursor = original.last;
  await wait(() => clients.every((c) => c.last >= cursor + 2));
  const back = join(cursor);
  await wait(() => back.last >= cursor + 2);
  console.log(
    'PASS reconnected after',
    cursor,
    'received',
    cursor + 1,
    'and',
    cursor + 2,
  );
  const next = Math.max(back.last, ...clients.map((c) => c.last)) + 1;
  await wait(() => [...clients, back].every((c) => c.last >= next));
  console.log('PASS ordered live delivery after replay', next);
}
run()
  .catch((e) => {
    console.error('FAIL', e.message);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const ws of sockets) ws.terminate();
    sockets.clear();
  });
