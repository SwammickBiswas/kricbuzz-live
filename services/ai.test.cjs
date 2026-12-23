const { test } = require('node:test'),
  assert = require('node:assert/strict');
const {
  score,
  line,
  summaries,
  validQuestion,
  generate,
} = require('./.ai-test/gemini.js');
const s = {
  innings: {
    battingTeam: 'IND',
    runs: 50,
    wickets: 1,
    legalBalls: 32,
    target: 121,
  },
};
const b = { bowler: 'A', batter: 'B', runs: 1, over: 6, overRuns: 9 };
test('match facts and boundaries', () => {
  assert.equal(score(s), 'IND 50/1 (5.2) · Target 121');
  assert.match(line({ ...b, wides: 1, isWicket: true }), /Wicket.*Wide/);
  assert.match(
    line({ ...b, noBalls: 1, batRuns: 6, runs: 7 }),
    /No-ball.*Six.*7 runs/,
  );
  assert.equal(summaries(b, s), '');
  assert.match(summaries({ ...b, overComplete: true }, s), /9 runs/);
  assert.match(
    summaries(
      { ...b, innings: 2, inningsComplete: true, matchComplete: true },
      s,
    ),
    /Match complete/,
  );
  assert.equal(validQuestion(' '), false);
  assert.equal(validQuestion('a'.repeat(301)), false);
});
test('mock Gemini response, quota limit and invalid output', async (t) => {
  const original = global.fetch;
  t.after(() => (global.fetch = original));
  const ask = () => generate('fake', 'gemini-3.1-flash-lite', 'score', s);
  global.fetch = async (url, opts) => {
    assert(!url.includes('fake'));
    assert.equal(opts.headers['x-goog-api-key'], 'fake');
    return Response.json({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: 'India have 50.' }] },
        },
      ],
    });
  };
  assert.equal(await ask(), 'India have 50.');
  global.fetch = async () => new Response('', { status: 429 });
  await assert.rejects(ask(), /429/);
  global.fetch = async () => Response.json({ candidates: [] });
  await assert.rejects(ask(), /Unusable/);
});
