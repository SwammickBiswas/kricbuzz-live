const { PGlite } = require('@electric-sql/pglite');
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const {
  submitSql,
  windowSql,
  settleSql,
  valid,
} = require('./.prediction-test/rules.js');
test('over picks, locks, duplicate, replay, void and boundaries', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
CREATE TYPE "Bucket" AS ENUM ('0-5','6-10','11+');
CREATE TABLE "Prediction" ("matchId" text,cycle int,innings int,"over" int,"userId" text,bucket "Bucket",points int,"scoredAt" timestamp,PRIMARY KEY("matchId",cycle,innings,"over","userId"));
CREATE TABLE "Match"(id text,"currentCycle" int,"lastSeq" int DEFAULT 5);
CREATE TABLE users(id text,disabled boolean,"clerkBlocked" boolean,"deletedAt" timestamp);
CREATE TABLE "Over"("matchId" text,cycle int,innings int,number int,state text,"lockedAt" timestamp,runs int,"endedAt" timestamp,"predictionClosesAt" timestamptz);
INSERT INTO "Match"(id,"currentCycle") VALUES('demo',1);
INSERT INTO users VALUES('fan',false,false,null),('blocked',true,false,null);`);
    for (const [n, runs, bucket, points] of [
      [1, 5, '0-5', 10],
      [2, 6, '6-10', 10],
      [3, 10, '6-10', 10],
      [4, 11, '11+', 10],
      [5, 0, '11+', 0],
      [6, 11, '0-5', 0],
      [7, 5, '6-10', 3],
      [8, 6, '0-5', 3],
      [9, 10, '11+', 3],
      [10, 11, '6-10', 3],
      [11, 2, '0-5', null],
    ]) {
      await db.query('INSERT INTO "Over" VALUES ($1,1,1,$2,\'OPEN\',NULL,$3)', [
        'demo',
        n,
        runs,
      ]);
      if (n === 1) {
        assert.equal(
          (await db.query(windowSql, ['demo'])).rows[0].closesAt,
          null,
        );
        assert.equal(
          (await db.query(submitSql, ['demo', 1, 1, 1, 'fan', bucket])).rows[0]
            .code,
          'WINDOW_EXPIRED',
        );
        await db.exec(
          "INSERT INTO \"Over\" VALUES ('demo',1,1,0,'COMPLETE',null,0,null)",
        );
      }
      await db.query(
        `UPDATE "Over" SET "endedAt"=timezone('UTC',now())-interval '16 seconds',state='COMPLETE' WHERE number=$1`,
        [n - 1],
      );
      assert.equal(
        (await db.query(windowSql, ['demo'])).rows[0].closesAt,
        null,
      );
      assert.equal(
        (await db.query(submitSql, ['demo', 1, 1, n, 'fan', bucket])).rows[0]
          .code,
        'WINDOW_EXPIRED',
      );
      await db.query(
        `UPDATE "Over" SET "endedAt"=timezone('UTC',now()) WHERE number=$1`,
        [n - 1],
      );
      const snapshot = (await db.query(windowSql, ['demo'])).rows[0];
      assert.ok(snapshot.closesAt > snapshot.serverNow);
      assert.equal(
        snapshot.closesAt,
        (await db.query(windowSql, ['demo'])).rows[0].closesAt,
      );
      const pick = async (user) =>
        (await db.query(submitSql, ['demo', 1, 1, n, user, bucket])).rows[0]
          .code;
      assert.equal(await pick('missing'), 'ACCOUNT_NOT_FOUND');
      assert.equal(
        (await db.query(submitSql, ['demo', 1, 1, 999, 'fan', bucket])).rows[0]
          .code,
        'OVER_NOT_FOUND',
      );
      await db.exec('UPDATE "Match" SET "currentCycle"=2');
      assert.equal(await pick('fan'), 'STALE_CYCLE');
      await db.exec('UPDATE "Match" SET "currentCycle"=1');
      assert.equal(await pick('blocked'), 'ACCOUNT_BLOCKED');
      assert.equal(await pick('fan'), 'ACCEPTED');
      assert.equal(await pick('fan'), 'ALREADY_PREDICTED');
      await db.exec(
        "UPDATE \"Over\" SET state='LOCKED'; INSERT INTO users VALUES ('late" +
          n +
          "',false,false,null)",
      );
      assert.equal(await pick('late' + n), 'WINDOW_CLOSED');
      await db.query('UPDATE "Over" SET state=$1 WHERE number=$2', [
        points === null ? 'ABANDONED' : 'COMPLETE',
        n,
      ]);
      assert.equal((await db.query(settleSql, ['demo'])).rows.length, 1);
      assert.equal((await db.query(settleSql, [null])).rows.length, 0);
      assert.equal(
        (await db.query('SELECT points FROM "Prediction" WHERE "over"=$1', [n]))
          .rows[0].points,
        points,
      );
    }
    assert.equal(
      valid({ matchId: 'demo', cycle: 1, innings: 1, over: 1, bucket: 'NO' }),
      false,
    );
  } finally {
    await db.close();
  }
});
