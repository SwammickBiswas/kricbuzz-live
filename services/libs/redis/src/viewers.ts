// A lease per hub is renewed every two seconds. Redis's own clock avoids host clock skew.
// Each script invocation atomically updates one lease and computes the global total.
export const VIEWERS_LUA = `
local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)
local instance = ARGV[1] or ''
local count = tonumber(ARGV[2]) or 0
if instance ~= '' then
  if count > 0 then
    redis.call('HSET', KEYS[1], instance, cjson.encode({count=count, expires=now+8000}))
    redis.call('PEXPIRE', KEYS[1], 12000)
  else
    redis.call('HDEL', KEYS[1], instance)
  end
end
local leases = redis.call('HGETALL', KEYS[1])
local total = 0
for i=1,#leases,2 do
  local ok, lease = pcall(cjson.decode, leases[i+1])
  if ok and type(lease) == 'table' and type(lease.expires) == 'number'
      and type(lease.count) == 'number' and lease.expires > now then
    total = total + lease.count
  else
    redis.call('HDEL', KEYS[1], leases[i])
  end
end
return total
`;

export function viewerKey(matchId: string) {
  return 'chat:viewers:v2:' + matchId;
}
