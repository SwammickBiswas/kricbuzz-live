const assert = require('node:assert/strict');
const WS = require('ws');
const base = 'http://localhost:4000/api';
async function get(path, expected = 200, method = 'GET') {
  const res = await fetch(base + path, {
    method,
    signal: AbortSignal.timeout(12000),
  });
  assert.equal(res.status, expected, path + ' returned ' + res.status);
  console.log('PASS', method, path, res.status);
  return res.json();
}
async function run() {
  const room = '/matches/demo';
  const page = await get(room + '/chat');
  assert(
    Array.isArray(page.messages) &&
      page.messages.every(
        (m) => m.matchId === 'demo' && m.cycle === page.cycle && !m.userId,
      ),
  );
  if (page.next)
    await get(room + '/chat?before=' + encodeURIComponent(page.next));
  await get(room + '/viewers');
  await get(room + '/chat', 401, 'POST');
  await get('/chat/moderation/pending', 401);
  const state = await get(room);
  const socket = new WS(
    'ws://localhost:4000/ws?matchId=demo&since=' + state.lastSeq,
  );
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(Error('Viewer event timeout')), 18000);
      socket.on('error', reject);
      socket.on('message', (raw) => {
        const e = JSON.parse(raw);
        if (e.type === 'chat.viewers' && e.viewers >= 1) {
          clearTimeout(t);
          console.log('PASS viewer event', e.viewers);
          resolve();
        }
      });
      socket.on('close', () => {
        clearTimeout(t);
        reject(Error('Socket closed'));
      });
    });
    if (process.argv.includes('--watch')) {
      console.log(
        'Send a normal message in the signed-in dashboard within 90 seconds.',
      );
      await new Promise((resolve, reject) => {
        const t = setTimeout(
          () => reject(Error('No approved chat event in 90 seconds')),
          90000,
        );
        socket.on('message', (raw) => {
          const e = JSON.parse(raw);
          if (e.type === 'chat.message' && e.matchId === 'demo') {
            clearTimeout(t);
            console.log('PASS chat.message', e.id, 'cycle', e.cycle);
            resolve();
          }
        });
      });
    }
  } finally {
    socket.close();
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
