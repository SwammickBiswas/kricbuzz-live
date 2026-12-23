import { createHash } from 'node:crypto';
export function clean(input: unknown) {
  if (
    typeof input !== 'string' ||
    /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e]/u.test(input)
  )
    return '';
  const s = input.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return [...s].length <= 300 ? s : '';
}
export const review = (s: string) =>
  /(?:https?:|www\.|\b[\w-]+\.[a-z]{2,}\b|(.)\1{9})/iu.test(s);
export function limitKeys(
  id: string,
  match: string,
  cycle: number,
  text: string,
) {
  const digest = createHash('sha256').update(text.toLowerCase()).digest('hex');
  return [
    'chat:{' + id + '}:rate',
    'chat:{' + id + '}:' + match + ':' + cycle + ':' + digest,
  ];
}
export const throttle = `
if redis.call('EXISTS',KEYS[2])==1 then return 2 end
local n=redis.call('INCR',KEYS[1])
if n==1 then redis.call('EXPIRE',KEYS[1],10) end
if n>5 then return 1 end
redis.call('SET',KEYS[2],'1','EX',30)
return 0`;
const outbox = `, emitted AS (
 INSERT INTO "OutboxEvent"(id,topic,key,payload)
 SELECT $1::text,CASE WHEN status='APPROVED' THEN 'chat.message.approved' ELSE 'chat.message.deleted' END,
 "matchId", jsonb_build_object('id',id,'matchId',"matchId",'cycle',cycle)
 FROM changed WHERE status IN ('APPROVED','REJECTED') RETURNING id
) SELECT id,status::text AS status,cycle FROM changed`;
export const insert =
  `WITH changed AS (
 INSERT INTO "ChatMessage"(id,"matchId",cycle,"userId",text,status)
 SELECT $2::text,m.id,m."currentCycle",u.id,$6::text,$7::"Moderation"
 FROM "Match" m JOIN users u ON u.id=$3
 WHERE m.id=$4 AND m."currentCycle"=$5::int AND NOT u.disabled AND NOT u."clerkBlocked" AND u."deletedAt" IS NULL
 FOR SHARE OF m,u RETURNING *
)` + outbox;
export const moderate =
  `WITH changed AS (
 UPDATE "ChatMessage" SET status=$3::text::"Moderation" WHERE id=$2 AND
 (status='PENDING' OR (status='APPROVED' AND $4::boolean AND $3::text='REJECTED'))
 RETURNING *
)` + outbox;
const fields = `id,"matchId",cycle,text,"createdAt",'Fan-'||left("userId",8) AS author`;
export const history = `SELECT ${fields} FROM "ChatMessage" WHERE "matchId"=$1 AND cycle=$2::int AND status='APPROVED'
 AND ($3::text IS NULL OR ("createdAt",id)<(SELECT "createdAt",id FROM "ChatMessage" WHERE id=$3 AND "matchId"=$1 AND cycle=$2::int))
 ORDER BY "createdAt" DESC,id DESC LIMIT 31`;
export const pending = `SELECT ${fields} FROM "ChatMessage" WHERE status='PENDING' ORDER BY "createdAt",id LIMIT 50`;
export const visible = `SELECT ${fields} FROM "ChatMessage" c WHERE id=$1 AND "matchId"=$2 AND status='APPROVED'
 AND EXISTS(SELECT FROM "Match" m WHERE m.id=c."matchId" AND m."currentCycle"=c.cycle)`;
