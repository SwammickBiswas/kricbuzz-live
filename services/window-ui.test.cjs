const vm = require('node:vm'),
  assert = require('node:assert/strict');
const src = require('node:fs')
  .readFileSync('prediction-live.cjs', 'utf8')
  .split('<script>')[1]
  .split('</script>')[0];
let now = 1000,
  load,
  ws,
  check = 0,
  clock,
  buttons = ['LOW', 'HIGH', 'MEDIUM'].map((pick) => ({ dataset: { pick } })),
  dom = {},
  cb,
  open = false;
const q = {
  seq: 2,
  matchId: 'demo',
  cycle: 1,
  innings: 1,
  over: 2,
  serverNow: 1000,
  closesAt: 16000,
  type: 'prediction.open',
};
const data = {
  demo: { lastSeq: 1, score: {}, teams: [] },
  me: [],
  leaderboard: { leaders: [] },
  stats: {},
};
const ctx = {
  window: { addEventListener: (_, fn) => (load = fn) },
  document: {
    getElementById: (k) => (dom[k] ??= { style: {}, replaceChildren() {} }),
    addEventListener() {},
    querySelectorAll: () => buttons,
    querySelector: () => ({}),
    createElement: () => ({}),
  },
  Clerk: {
    load: async () => {},
    isSignedIn: true,
    addListener() {},
    mountUserButton() {},
    session: { id: 1, getToken: async () => 'test' },
  },
  WebSocket: class {
    constructor() {
      ws = this;
    }
  },
  Date: class extends Date {
    static now() {
      return now;
    }
  },
  performance: { now: () => now },
  AbortSignal,
  clearTimeout: () => (cb = null),
  setTimeout: (f) => (cb = f),
  setInterval: (f) => (clock = f),
  fetch: async (url) => ({
    ok: true,
    json: async () => {
      if (url.endsWith('questions')) {
        check++;
        return {
          seq: data.demo.lastSeq,
          serverNow: now,
          questions: open ? [q] : [],
        };
      }
      return data[url.split('/').pop()];
    },
  }),
};
vm.runInNewContext(src, ctx);
const flush = () => new Promise((r) => setImmediate(r)),
  frame = (x) => ws.onmessage({ data: JSON.stringify(x) });
(async () => {
  await load();
  await flush();
  ws.onopen();
  await flush();
  assert.equal(check, 1);
  frame(q);
  assert(buttons[0].disabled);
  data.demo.lastSeq = 2;
  frame({ type: 'ball', score: {}, seq: 2, overComplete: true });
  assert(!buttons[0].disabled);
  now = 5000;
  clock();
  assert.match(dom.count.textContent, /11s/);
  ws.onclose();
  assert(buttons[0].disabled);
  open = true;
  await cb();
  ws.onopen();
  await flush();
  assert.match(dom.count.textContent, /11s/);
  now = 16001;
  clock();
  assert(buttons[0].disabled);
  frame(q);
  assert(buttons[0].disabled);
  data.demo.lastSeq = 3;
  frame({ type: 'ball', score: {}, seq: 3, overComplete: true });
  q.closesAt = 31001;
  q.seq = 3;
  q.over = 3;
  cb();
  await flush();
  assert(!buttons[0].disabled);
  frame({ ...q, type: 'prediction.locked' });
  assert(buttons[0].disabled);
  assert.equal(check, 3);
  console.log(
    'PASS early event, countdown, reconnect, expiry, stale open, missing event recovery and lock',
  );
})();
