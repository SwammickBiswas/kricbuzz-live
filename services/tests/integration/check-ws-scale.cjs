// Isolated test: real Redis, two independent Node processes hosting LiveFeed,
// real gateway proxy, and an in-memory match history HTTP fixture. No DB/Kafka/Clerk needed.
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const Redis = require('ioredis');
const WS = require('ws');
const { setTimeout: pause } = require('node:timers/promises');
require('reflect-metadata');
require('ts-node/register/transpile-only');
require('tsconfig-paths/register');

const { VIEWERS_LUA, viewerKey } = require('../../libs/redis/src/viewers.ts');
const { realtimePorts, roundRobin } = require('../../apps/api-gateway/src/realtime-ports.ts');
const { NestFactory } = require('@nestjs/core');

async function appOnRandomPort(module) {
  const app = await NestFactory.create(module, { logger: false });
  await app.listen(0, '127.0.0.1');
  return app;
}
async function worker() {
  const { LiveFeedModule } = require('../../apps/realtime-service/src/live-feed.ts');
  const app = await appOnRandomPort(LiveFeedModule);
  process.send({ port: app.getHttpServer().address().port });
  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    await app.close();
    process.exit(0);
  };
  process.once('message', stop);
  process.once('disconnect', stop);
  process.once('SIGTERM', stop);
}
if (process.argv[2] === '--hub') {
  worker().catch(e => { console.error(e.message); process.exit(1); });
} else {
  main().catch(e => { console.error('FAIL:', e.message); process.exitCode = 1; });
}
async function main() {
  const picker = roundRobin(realtimePorts('4004,4008'));
  assert.deepEqual(Array.from({length:5}, picker), [4004,4008,4004,4008,4004]);
  assert.deepEqual(realtimePorts(undefined), [4004]);
  for (const bad of ['4004,4004','4004,','https://other','0','65536'])
    assert.throws(() => realtimePorts(bad));

  const url = process.env.SCALE_TEST_REDIS_URL || 'redis://127.0.0.1:6379';
  // Only use a local test Redis, never the production environment.
  const parsed = new URL(url);
  assert.equal(parsed.protocol, 'redis:');
  assert(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname), 'Use local test Redis only.');
  const redis = new Redis(url, { maxRetriesPerRequest: 1, retryStrategy: () => null, lazyConnect: true });
  redis.on('error', () => {});
  const id = 'scale-' + randomUUID();
  const key = viewerKey(id), channel = 'match:' + id + ':balls';
  const secret = randomUUID() + randomUUID();
  const history = [], children = [], sockets = new Set();
  let gateway, server, failure;
  const wait = async (predicate, label, timeout = 15000) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (failure) throw failure;
      if (await predicate()) return;
      await pause(30);
    }
    throw Error('Timeout: ' + label);
  };
  const startHub = async () => {
    const child = fork(__filename, ['--hub'], { env: { ...process.env,
      REDIS_URL: url, MATCH_SERVICE_URL: 'http://127.0.0.1:' + server.address().port,
      MATCH_INTERNAL_KEY: secret }, stdio: ['ignore','inherit','inherit','ipc'] });
    children.push(child);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Hub startup timed out')), 45000);
      child.once('message', m => { clearTimeout(timer); resolve(m.port); });
      child.once('error', e => { clearTimeout(timer); reject(e); });
      child.once('exit', code => { clearTimeout(timer); reject(Error('Hub exited ' + code)); });
    });
  };
  function join(since) {
    const list = [], times = new Map();
    const ws = new WS('ws://127.0.0.1:' + gateway.getHttpServer().address().port +
      '/ws?matchId=' + id + '&since=' + since);
    sockets.add(ws);
    ws.on('error', e => { if(sockets.has(ws)) failure=e; });
    ws.on('close', (code) => { if(sockets.has(ws)) failure=Error('Unexpected close '+code); });
    ws.on('message', raw => {
      try {
        const e = JSON.parse(raw.toString());
        if (e.type !== 'ball') return;
        assert.equal(e.matchId, id);
        assert.equal(e.seq, since + list.length + 1);
        list.push(e.seq); times.set(e.seq, performance.now());
      } catch(e) { failure=e; }
    });
    return {ws,list,times};
  }
  function disconnect(c) {
    sockets.delete(c.ws); c.ws.terminate();
  }
  async function publish() {
    const e = {type:'ball',matchId:id,seq:history.length+1};
    history.push(e);
    const at = performance.now();
    assert.equal(await redis.publish(channel,JSON.stringify(e)),2,'Both hubs must subscribe');
    return { seq:e.seq, at };
  }
  const total = async () => Number(await redis.eval(VIEWERS_LUA,1,key,'',0));
  try {
    await redis.connect(); await redis.ping();
    server = createServer((req,res) => {
      const u = new URL(req.url, 'http://localhost');
      if (req.headers['x-match-key'] !== secret ||
          u.pathname !== '/internal/matches/' + id + '/balls') { res.writeHead(404).end(); return; }
      const since = Number(u.searchParams.get('since'));
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({balls:history.filter(e=>e.seq>since)}));
    });
    server.listen(0,'127.0.0.1'); await once(server,'listening');
    const ports = await Promise.all([startHub(),startHub()]);
    assert.notEqual(ports[0],ports[1]);
    process.env.REALTIME_SERVICE_PORTS=ports.join(',');
    const { WsProxyModule } = require('../../apps/api-gateway/src/ws-proxy.ts');
    gateway = await appOnRandomPort(WsProxyModule);
    const clients = Array.from({length:10},()=>join(0));
    await wait(async () => await total()===10,'all 10 viewers');
    const leases = await redis.hgetall(key);
    assert.equal(Object.keys(leases).length,2);
    assert.deepEqual(Object.values(leases).map(v=>JSON.parse(v).count).sort(),[5,5]);
    console.log('PASS gateway distributed 10 clients across two independent hub processes (5 + 5)');
    for(let i=0;i<3;i++){
      const {seq,at}=await publish();
      await wait(()=>clients.every(c=>c.times.has(seq)),'live ball '+seq);
      const max=Math.max(...clients.map(c=>c.times.get(seq)-at));
      assert(max<1000,'Redis publish to all clients exceeded 1 second: '+max.toFixed(1)+' ms');
      console.log('PASS ball '+seq+': 10/10, publish-to-last '+max.toFixed(1)+' ms');
    }
    const former=clients.pop(); disconnect(former);
    await wait(async()=>await total()===9,'viewer count after disconnect');
    const missed=await publish();
    await wait(()=>clients.every(c=>c.times.has(missed.seq)),'live delivery during disconnect');
    const rejoined=join(missed.seq-1);
    await wait(()=>rejoined.list.includes(missed.seq),'ordered replay');
    clients.push(rejoined);
    const next=await publish();
    await wait(()=>clients.every(c=>c.times.has(next.seq)),'ordered live after replay');
    await wait(async()=>await total()===10,'aggregate viewers restored');
    console.log('PASS ordered replay then live delivery; aggregate viewer count restored');
    for(const c of clients) disconnect(c);
    await wait(async()=>await total()===0,'all viewer leases removed');
    console.log('PASS aggregate viewer count returns to zero');
    // Test a stale lease as if a hub had died abruptly, without waiting 8 seconds.
    await redis.hset(key,'expired-test',JSON.stringify({count:99,expires:0}));
    assert.equal(await total(),0); assert.equal(await redis.hlen(key),0);
    console.log('PASS stale viewer lease ignored and pruned');
    console.log('G1 local isolated integration passed. Not a production load test.');
  } finally {
    for(const ws of sockets) ws.terminate();
    sockets.clear();
    if(gateway) await gateway.close();
    for(const c of children) if(c.connected) c.send('stop');
    await Promise.all(children.map(c=>c.exitCode!==null || c.signalCode!==null ? Promise.resolve() :
      Promise.race([once(c,'exit'),pause(5000).then(()=>c.kill())])));
    if(server) await new Promise(resolve=>server.close(resolve));
    if(redis.status==='ready') await redis.del(key).catch(()=>{});
    redis.disconnect();
  }
}
