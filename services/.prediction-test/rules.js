"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.settleSql = exports.submitSql = exports.windowSql = exports.choices = void 0;
exports.valid = valid;
exports.choices = { LOW: '0-5', MEDIUM: '6-10', HIGH: '11+' };
function valid(p) {
    return (!!p &&
        typeof p.matchId === 'string' &&
        /^[\w-]{1,64}$/.test(p.matchId) &&
        [p.cycle, p.innings, p.over].every((n) => Number.isInteger(n) && n > 0 && n <= 2147483647) &&
        typeof p.bucket === 'string' &&
        Object.hasOwn(exports.choices, p.bucket));
}
const expiry = `COALESCE(o."predictionClosesAt",(SELECT (prev."endedAt" AT TIME ZONE 'UTC') + interval '15 seconds'
FROM "Over" prev WHERE prev."matchId"=o."matchId" AND prev.cycle=o.cycle
AND prev.innings=o.innings AND prev.number=o.number-1 AND prev.state='COMPLETE'))`;
exports.windowSql = `
WITH active AS MATERIALIZED (
SELECT m.id,m."currentCycle" AS cycle,m."lastSeq" AS seq,o.innings,o.number AS "over",
${expiry} AS deadline,clock_timestamp() AS observed
FROM "Match" m LEFT JOIN "Over" o ON m.id=o."matchId" AND m."currentCycle"=o.cycle
AND o.state='OPEN' AND o."lockedAt" IS NULL
WHERE m.id=$1 ORDER BY o.innings DESC,o.number DESC LIMIT 1)
SELECT id,cycle,seq,innings,"over",floor(extract(epoch from observed)*1000)::float8 AS "serverNow",
CASE WHEN deadline>observed THEN floor(extract(epoch from deadline)*1000)::float8 END AS "closesAt" FROM active`;
// A shared lock conflicts with the scorer's UPDATE, but permits parallel submissions.
exports.submitSql = `
WITH account AS MATERIALIZED (
 SELECT id, NOT disabled AND NOT "clerkBlocked" AND "deletedAt" IS NULL AS eligible
 FROM users WHERE id=$5 FOR SHARE
), target AS MATERIALIZED (
 SELECT o.*, m."currentCycle", ${expiry} AS deadline FROM "Over" o JOIN "Match" m ON m.id=o."matchId"
 WHERE o."matchId"=$1 AND o.cycle=$2::int AND o.innings=$3::int AND o.number=$4::int
 FOR SHARE OF o
), saved AS (
 INSERT INTO "Prediction" ("matchId",cycle,innings,"over","userId",bucket)
 SELECT o."matchId",o.cycle,o.innings,o.number,u.id,$6::"Bucket"
 FROM target o CROSS JOIN account u
 WHERE u.eligible AND o."currentCycle"=o.cycle AND o.state='OPEN' AND o."lockedAt" IS NULL AND o.deadline>clock_timestamp()
 ON CONFLICT ("matchId",cycle,innings,"over","userId") DO NOTHING
 RETURNING "matchId",cycle,innings,"over",bucket::text AS choice
)
SELECT s.*,CASE
 WHEN s.choice IS NOT NULL THEN 'ACCEPTED'
 WHEN NOT EXISTS(SELECT FROM account) THEN 'ACCOUNT_NOT_FOUND'
 WHEN NOT EXISTS(SELECT FROM account WHERE eligible) THEN 'ACCOUNT_BLOCKED'
 WHEN NOT EXISTS(SELECT FROM target) THEN 'OVER_NOT_FOUND'
 WHEN EXISTS(SELECT FROM target WHERE "currentCycle"<>cycle) THEN 'STALE_CYCLE'
 WHEN EXISTS(SELECT FROM "Prediction" WHERE "matchId"=$1 AND cycle=$2::int AND innings=$3::int AND "over"=$4::int AND "userId"=$5) THEN 'ALREADY_PREDICTED'
 WHEN EXISTS(SELECT FROM target WHERE state<>'OPEN' OR "lockedAt" IS NOT NULL) THEN 'WINDOW_CLOSED'
 WHEN EXISTS(SELECT FROM target WHERE deadline IS NULL OR deadline<=clock_timestamp()) THEN 'WINDOW_EXPIRED'
 ELSE 'ALREADY_PREDICTED' END AS code
FROM (VALUES(1)) anchor(n) LEFT JOIN saved s ON true`;
exports.settleSql = `
UPDATE "Prediction" p SET "scoredAt"=now(), points=CASE
WHEN o.state='ABANDONED' THEN NULL
WHEN p.bucket::text=CASE WHEN o.runs<=5 THEN '0-5' WHEN o.runs<=10 THEN '6-10' ELSE '11+' END THEN 10
WHEN p.bucket::text='6-10' OR o.runs BETWEEN 6 AND 10 THEN 3 ELSE 0 END
FROM "Over" o WHERE (p."matchId",p.cycle,p.innings,p."over")=(o."matchId",o.cycle,o.innings,o.number)
AND o.state IN ('COMPLETE','ABANDONED') AND p."scoredAt" IS NULL
AND ($1::text IS NULL OR p."matchId"=$1)
RETURNING p."matchId",p.cycle`;
