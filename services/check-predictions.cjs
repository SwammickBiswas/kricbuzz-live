const assert = require('node:assert/strict');
async function run() {
  const base = 'http://localhost:4000/api';
  async function call(path, status = 200, body, token) {
    const r = await fetch(base + path, {
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const json = await r.json();
    assert.equal(
      r.status,
      status,
      path + ' ' + r.status + ' ' + JSON.stringify(json),
    );
    console.log('PASS', path, r.status);
    return json;
  }
  const path = '/matches/demo/questions';
  console.log(await call(path));
  await call('/matches/demo/leaderboard');
  await call('/leaderboard/global');
  await call('/predictions', 401, {});
  await call('/predictions/me', 401);
  const token = process.env.TEST_CLERK_TOKEN;
  if (!token || !process.argv.includes('--submit')) return;
  await call('/predictions/me/stats', 200, undefined, token);
  for (let i = 0; i < 60; i++) {
    const [q] = (await call(path)).questions;
    if (q) {
      const { choices, ...rest } = q;
      const pick = { ...rest, bucket: 'MEDIUM' };
      await call('/predictions', 201, pick, token);
      await call('/predictions', 409, pick, token);
      console.log((await call('/predictions/me', 200, undefined, token))[0]);
      return;
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw Error('No open over observed');
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
