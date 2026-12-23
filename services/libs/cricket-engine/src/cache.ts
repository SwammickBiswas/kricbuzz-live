import type Redis from 'ioredis';
import type { Transition, MatchState } from './engine';

// Use one Redis hash tag so multi-key operations can run on a cluster.
// Compare decimal strings without Lua floating point rounding.
const apply = `
local last = redis.call("GET", KEYS[1])
local seq = ARGV[1]
if last then
 if #last > #seq or (#last == #seq and last >= seq) then return 0 end
 if last ~= ARGV[2] then return -1 end
elseif ARGV[2] ~= "0" then return -1 end
local t = redis.call("TYPE",KEYS[3]).ok
if t ~= "none" and t ~= "list" then return redis.error_reply("Invalid recent list") end
if ARGV[6] == "1" then redis.call("DEL",KEYS[3]) end
redis.call("LPUSH",KEYS[3],ARGV[4])
redis.call("LTRIM",KEYS[3],0,29)
redis.call("SET",KEYS[2],ARGV[3])
redis.call("SET",KEYS[1],seq)
redis.call("PUBLISH",ARGV[5],ARGV[4])
return 1
`;
const restore = `
local last=redis.call("GET",KEYS[1])
if last and (#last>#ARGV[1] or (#last==#ARGV[1] and last>ARGV[1]) or (last==ARGV[1] and redis.call('EXISTS',KEYS[2])==1)) then return 0 end
redis.call("DEL",KEYS[3])
redis.call("SET",KEYS[2],ARGV[2])
redis.call("SET",KEYS[1],ARGV[1])
return 1
`;
export function keys(id: string) {
  if (!/^[\w-]{1,64}$/.test(id)) throw new Error('Bad match id');
  const base = 'krikbuzz:v1:{' + id + '}:';
  return {
    seq: base + 'seq',
    state: base + 'state',
    recent: base + 'recent',
    channel: 'match:' + id + ':balls',
  };
}
export class ScoreCache {
  constructor(private readonly client: Redis) {}
  async read(id: string): Promise<MatchState | null> {
    const value = await this.client.get(keys(id).state);
    return value ? (JSON.parse(value) as MatchState) : null;
  }
  async recent(id: string): Promise<Transition['event'][]> {
    return (await this.client.lrange(keys(id).recent, 0, 29))
      .reverse()
      .map((s) => JSON.parse(s));
  }
  async publishCommitted({ state, event }: Transition) {
    if (
      state.matchId !== event.matchId ||
      state.seq !== event.seq ||
      state.cycle !== event.cycle ||
      !Number.isSafeInteger(state.seq) ||
      state.seq < 1
    )
      throw new Error('Mismatched snapshot');
    const k = keys(state.matchId);
    const code = await this.client.eval(
      apply,
      3,
      k.seq,
      k.state,
      k.recent,
      String(state.seq),
      String(state.seq - 1),
      JSON.stringify(state),
      JSON.stringify(event),
      k.channel,
      event.innings === 1 && event.over === 1 && event.opening ? '1' : '0',
    );
    return code === 1 ? 'published' : code === 0 ? 'stale' : 'gap';
  }
  // Rehydrate from a trusted committed snapshot. Clients replay missed balls from SQL.
  async restoreCommitted(s: MatchState) {
    if (!Number.isSafeInteger(s.seq) || s.seq < 0)
      throw new Error('Invalid sequence');
    const k = keys(s.matchId);
    return (
      (await this.client.eval(
        restore,
        3,
        k.seq,
        k.state,
        k.recent,
        String(s.seq),
        JSON.stringify(s),
      )) === 1
    );
  }
}
