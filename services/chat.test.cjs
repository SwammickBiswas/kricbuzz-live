const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { randomUUID: id } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite'),
  Redis = require('ioredis');
const q = require(process.env.CHAT_RULES || './.chat-test/chat.js');
test('content policy', () => {
  assert.equal(q.clean('  hi   team '), 'hi team');
  assert.equal(q.clean('a'.repeat(301)), '');
  assert(q.review('www.example.com'));
  assert(!q.review('Nice shot!'));
});
test('moderation, account checks, cycle boundaries, outbox and pagination', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
 CREATE TYPE "Moderation" AS ENUM('APPROVED','PENDING','REJECTED');
 CREATE TABLE "Match"(id text primary key,"currentCycle" int);
 CREATE TABLE users(id text primary key,disabled boolean,"clerkBlocked" boolean,"deletedAt" timestamp);
 CREATE TABLE "ChatMessage"(id text primary key,"matchId" text,cycle int,"userId" text,text text,status "Moderation","createdAt" timestamp default now());
 CREATE TABLE "OutboxEvent"(id text primary key,topic text,key text,payload jsonb);
 INSERT INTO "Match" VALUES('demo',7);
 INSERT INTO users VALUES('fan',false,false,null),('blocked',false,true,null);`);
    const rows = async (sql, ...params) => (await db.query(sql, params)).rows;
    const a = id(),
      b = id();
    const send = (mid, u, c, s) =>
      rows(q.insert, id(), mid, u, 'demo', c, 'hello', s);
    const read = (before = null) => rows(q.history, 'demo', 7, before);
    assert.equal((await send(id(), 'blocked', 7, 'APPROVED')).length, 0);
    assert.equal((await send(id(), 'fan', 6, 'APPROVED')).length, 0);
    await send(a, 'fan', 7, 'PENDING');
    assert.equal((await rows(q.pending)).length, 1);
    assert.equal((await read()).length, 0);
    assert.equal((await rows('SELECT * FROM "OutboxEvent"')).length, 0);
    await rows(q.moderate, id(), a, 'APPROVED', false);
    assert.equal(
      (await rows(q.moderate, id(), a, 'APPROVED', false)).length,
      0,
    );
    await send(b, 'fan', 7, 'APPROVED');
    const all = await read();
    assert.equal(all.length, 2);
    assert.equal((await read(all[0].id))[0].id, all[1].id);
    assert.equal((await rows(q.visible, a, 'demo')).length, 1);
    await rows(q.moderate, id(), a, 'REJECTED', true);
    assert.equal((await rows(q.visible, a, 'demo')).length, 0);
    assert.equal((await read()).length, 1);
    assert.equal((await rows('SELECT * FROM "OutboxEvent"')).length, 3);
    await db.exec('UPDATE "Match" SET "currentCycle"=8');
    assert.equal((await rows(q.visible, b, 'demo')).length, 0);
  } finally {
    await db.close();
  }
});
test(
  'Redis duplicate and rate limits',
  { skip: !process.env.REDIS_URL },
  async () => {
    const redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
    const user = id();
    const run = (t) =>
      redis.eval(q.throttle, 2, ...q.limitKeys(user, 'demo', 1, t));
    try {
      assert.equal(await run('Nice'), 0);
      assert.equal(await run('NICE'), 2);
      for (let n = 0; n < 4; n++) assert.equal(await run(String(n)), 0);
      assert.equal(await run('sixth'), 1);
    } finally {
      redis.disconnect();
    }
  },
);
