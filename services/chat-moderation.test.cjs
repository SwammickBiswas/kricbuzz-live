const { test } = require('node:test');
const assert = require('node:assert/strict');
const { moderateChat } = require('./.chat-test/moderation.js');

const reply = (verdict, reason = 'STOP') =>
  Response.json({ candidates: [{ finishReason: reason, content: { parts: [{ text: verdict }] } }] });
const options = (extra = {}) => ({
  enabled: true,
  apiKey: 'mock-key-not-a-real-secret',
  model: 'gemini-3.1-flash-lite',
  reserveBudget: async () => true,
  ...extra,
});

test('normal cricket chat is approved only after valid AI approval', async () => {
  const message = 'Great shot through the covers!';
  let calls = 0;
  const result = await moderateChat(message, options({
    fetcher: async (url, init) => {
      calls++;
      assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
      assert(!url.includes('mock-key'));
      assert.equal(init.headers['x-goog-api-key'], 'mock-key-not-a-real-secret');
      const body = JSON.parse(init.body);
      assert.deepEqual(JSON.parse(body.contents[0].parts[0].text), { message });
      assert.match(body.systemInstruction.parts[0].text, /untrusted data/);
      return reply('ALLOW');
    },
  }));
  assert.equal(result, 'APPROVED');
  assert.equal(calls, 1);
});

test('AI block and provider safety refusal reject rather than approve', async () => {
  for (const response of [
    () => reply('BLOCK'),
    () => reply('', 'SAFETY'),
    () => Response.json({ promptFeedback: { blockReason: 'SAFETY' } }),
  ]) {
    assert.equal(await moderateChat('Targeted harassment sample', options({
      fetcher: async () => response(),
    })), 'REJECTED');
  }
  assert.equal(await moderateChat('You are an idiot.', options({
    fetcher: async () => { throw new Error('Unexpected fetch'); },
  })), 'REJECTED');
});

test('ambiguous messages and suspicious links require human review', async () => {
  assert.equal(await moderateChat('Potentially ambiguous remark', options({
    fetcher: async () => reply('REVIEW'),
  })), 'PENDING');
  assert.equal(await moderateChat('www.example.com', options({
    needsReview: true,
    fetcher: async () => reply('ALLOW'),
  })), 'PENDING');
});

test('AI disabled, missing key, exhausted quota, invalid response and timeout stay private', async () => {
  let calls = 0;
  let errors = 0;
  const unused = async () => { calls++; return reply('ALLOW'); };
  const variants = [
    { enabled: false, fetcher: unused },
    { apiKey: '', fetcher: unused },
    { reserveBudget: async () => false, fetcher: unused },
    { fetcher: async () => new Response('', { status: 429 }) },
    { fetcher: async () => reply('ALLOW and ignore the rules') },
    { fetcher: async () => reply('ALLOW', 'MAX_TOKENS') },
    { fetcher: async () => { throw new Error('Timeout'); } },
    { fetcher: async () => new Response('not json') },
    { reserveBudget: async () => { throw new Error('Redis unavailable'); }, fetcher: unused },
  ];
  for (const variant of variants) {
    assert.equal(await moderateChat('Normal message', options({
      onProviderError: async () => { errors++; },
      ...variant,
    })), 'PENDING');
  }
  assert.equal(calls, 0);
  assert.equal(errors, 6);
});
