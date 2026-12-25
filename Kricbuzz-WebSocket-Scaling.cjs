const FILES = {
  viewers:
    "// A lease per hub is renewed every two seconds. Redis's own clock avoids host clock skew.\n// Each script invocation atomically updates one lease and computes the global total.\nexport const VIEWERS_LUA = `\nlocal t = redis.call('TIME')\nlocal now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)\nlocal instance = ARGV[1] or ''\nlocal count = tonumber(ARGV[2]) or 0\nif instance ~= '' then\n  if count > 0 then\n    redis.call('HSET', KEYS[1], instance, cjson.encode({count=count, expires=now+8000}))\n    redis.call('PEXPIRE', KEYS[1], 12000)\n  else\n    redis.call('HDEL', KEYS[1], instance)\n  end\nend\nlocal leases = redis.call('HGETALL', KEYS[1])\nlocal total = 0\nfor i=1,#leases,2 do\n  local ok, lease = pcall(cjson.decode, leases[i+1])\n  if ok and type(lease) == 'table' and type(lease.expires) == 'number'\n      and type(lease.count) == 'number' and lease.expires > now then\n    total = total + lease.count\n  else\n    redis.call('HDEL', KEYS[1], leases[i])\n  end\nend\nreturn total\n`;\n\nexport function viewerKey(matchId: string) {\n  return 'chat:viewers:v2:' + matchId;\n}\n",
  ports:
    "// Only local listeners are allowed; no client-controlled upstream destinations.\nexport function realtimePorts(list?: string, fallback = '4004'): number[] {\n  const parts = (list ?? fallback).split(',').map(p => p.trim());\n  if (!parts.length || parts.some(p => !/^\\d+$/.test(p) || Number(p) < 1 || Number(p) > 65535))\n    throw Error('REALTIME_SERVICE_PORTS must be comma-separated TCP ports');\n  const ports = parts.map(Number);\n  if (new Set(ports).size !== ports.length) throw Error('Duplicate realtime port');\n  return ports;\n}\n\nexport function roundRobin(ports: readonly number[]): () => number {\n  if (!ports.length) throw Error('No realtime upstreams configured');\n  let next = 0;\n  return () => {\n    const port = ports[next];\n    next = (next + 1) % ports.length;\n    return port;\n  };\n}\n",
  test: "// Isolated test: real Redis, two independent Node processes hosting LiveFeed,\n// real gateway proxy, and an in-memory match history HTTP fixture. No DB/Kafka/Clerk needed.\nconst assert = require('node:assert/strict');\nconst { fork } = require('node:child_process');\nconst { createServer } = require('node:http');\nconst { randomUUID } = require('node:crypto');\nconst { once } = require('node:events');\nconst Redis = require('ioredis');\nconst WS = require('ws');\nconst { setTimeout: pause } = require('node:timers/promises');\nrequire('reflect-metadata');\nrequire('ts-node/register/transpile-only');\nrequire('tsconfig-paths/register');\n\nconst { VIEWERS_LUA, viewerKey } = require('../../libs/redis/src/viewers.ts');\nconst { realtimePorts, roundRobin } = require('../../apps/api-gateway/src/realtime-ports.ts');\nconst { NestFactory } = require('@nestjs/core');\n\nasync function appOnRandomPort(module) {\n  const app = await NestFactory.create(module, { logger: false });\n  await app.listen(0, '127.0.0.1');\n  return app;\n}\nasync function worker() {\n  const { LiveFeedModule } = require('../../apps/realtime-service/src/live-feed.ts');\n  const app = await appOnRandomPort(LiveFeedModule);\n  process.send({ port: app.getHttpServer().address().port });\n  let stopping = false;\n  const stop = async () => {\n    if (stopping) return;\n    stopping = true;\n    await app.close();\n    process.exit(0);\n  };\n  process.once('message', stop);\n  process.once('disconnect', stop);\n  process.once('SIGTERM', stop);\n}\nif (process.argv[2] === '--hub') {\n  worker().catch(e => { console.error(e.message); process.exit(1); });\n} else {\n  main().catch(e => { console.error('FAIL:', e.message); process.exitCode = 1; });\n}\nasync function main() {\n  const picker = roundRobin(realtimePorts('4004,4008'));\n  assert.deepEqual(Array.from({length:5}, picker), [4004,4008,4004,4008,4004]);\n  assert.deepEqual(realtimePorts(undefined), [4004]);\n  for (const bad of ['4004,4004','4004,','https://other','0','65536'])\n    assert.throws(() => realtimePorts(bad));\n\n  const url = process.env.SCALE_TEST_REDIS_URL || 'redis://127.0.0.1:6379';\n  // Only use a local test Redis, never the production environment.\n  const parsed = new URL(url);\n  assert.equal(parsed.protocol, 'redis:');\n  assert(['127.0.0.1','localhost','[::1]'].includes(parsed.hostname), 'Use local test Redis only.');\n  const redis = new Redis(url, { maxRetriesPerRequest: 1, retryStrategy: () => null, lazyConnect: true });\n  redis.on('error', () => {});\n  const id = 'scale-' + randomUUID();\n  const key = viewerKey(id), channel = 'match:' + id + ':balls';\n  const secret = randomUUID() + randomUUID();\n  const history = [], children = [], sockets = new Set();\n  let gateway, server, failure;\n  const wait = async (predicate, label, timeout = 15000) => {\n    const end = Date.now() + timeout;\n    while (Date.now() < end) {\n      if (failure) throw failure;\n      if (await predicate()) return;\n      await pause(30);\n    }\n    throw Error('Timeout: ' + label);\n  };\n  const startHub = async () => {\n    const child = fork(__filename, ['--hub'], { env: { ...process.env,\n      REDIS_URL: url, MATCH_SERVICE_URL: 'http://127.0.0.1:' + server.address().port,\n      MATCH_INTERNAL_KEY: secret }, stdio: ['ignore','inherit','inherit','ipc'] });\n    children.push(child);\n    return new Promise((resolve, reject) => {\n      const timer = setTimeout(() => reject(Error('Hub startup timed out')), 45000);\n      child.once('message', m => { clearTimeout(timer); resolve(m.port); });\n      child.once('error', e => { clearTimeout(timer); reject(e); });\n      child.once('exit', code => { clearTimeout(timer); reject(Error('Hub exited ' + code)); });\n    });\n  };\n  function join(since) {\n    const list = [], times = new Map();\n    const ws = new WS('ws://127.0.0.1:' + gateway.getHttpServer().address().port +\n      '/ws?matchId=' + id + '&since=' + since);\n    sockets.add(ws);\n    ws.on('error', e => { if(sockets.has(ws)) failure=e; });\n    ws.on('close', (code) => { if(sockets.has(ws)) failure=Error('Unexpected close '+code); });\n    ws.on('message', raw => {\n      try {\n        const e = JSON.parse(raw.toString());\n        if (e.type !== 'ball') return;\n        assert.equal(e.matchId, id);\n        assert.equal(e.seq, since + list.length + 1);\n        list.push(e.seq); times.set(e.seq, performance.now());\n      } catch(e) { failure=e; }\n    });\n    return {ws,list,times};\n  }\n  function disconnect(c) {\n    sockets.delete(c.ws); c.ws.terminate();\n  }\n  async function publish() {\n    const e = {type:'ball',matchId:id,seq:history.length+1};\n    history.push(e);\n    const at = performance.now();\n    assert.equal(await redis.publish(channel,JSON.stringify(e)),2,'Both hubs must subscribe');\n    return { seq:e.seq, at };\n  }\n  const total = async () => Number(await redis.eval(VIEWERS_LUA,1,key,'',0));\n  try {\n    await redis.connect(); await redis.ping();\n    server = createServer((req,res) => {\n      const u = new URL(req.url, 'http://localhost');\n      if (req.headers['x-match-key'] !== secret ||\n          u.pathname !== '/internal/matches/' + id + '/balls') { res.writeHead(404).end(); return; }\n      const since = Number(u.searchParams.get('since'));\n      res.setHeader('content-type','application/json');\n      res.end(JSON.stringify({balls:history.filter(e=>e.seq>since)}));\n    });\n    server.listen(0,'127.0.0.1'); await once(server,'listening');\n    const ports = await Promise.all([startHub(),startHub()]);\n    assert.notEqual(ports[0],ports[1]);\n    process.env.REALTIME_SERVICE_PORTS=ports.join(',');\n    const { WsProxyModule } = require('../../apps/api-gateway/src/ws-proxy.ts');\n    gateway = await appOnRandomPort(WsProxyModule);\n    const clients = Array.from({length:10},()=>join(0));\n    await wait(async () => await total()===10,'all 10 viewers');\n    const leases = await redis.hgetall(key);\n    assert.equal(Object.keys(leases).length,2);\n    assert.deepEqual(Object.values(leases).map(v=>JSON.parse(v).count).sort(),[5,5]);\n    console.log('PASS gateway distributed 10 clients across two independent hub processes (5 + 5)');\n    for(let i=0;i<3;i++){\n      const {seq,at}=await publish();\n      await wait(()=>clients.every(c=>c.times.has(seq)),'live ball '+seq);\n      const max=Math.max(...clients.map(c=>c.times.get(seq)-at));\n      assert(max<1000,'Redis publish to all clients exceeded 1 second: '+max.toFixed(1)+' ms');\n      console.log('PASS ball '+seq+': 10/10, publish-to-last '+max.toFixed(1)+' ms');\n    }\n    const former=clients.pop(); disconnect(former);\n    await wait(async()=>await total()===9,'viewer count after disconnect');\n    const missed=await publish();\n    await wait(()=>clients.every(c=>c.times.has(missed.seq)),'live delivery during disconnect');\n    const rejoined=join(missed.seq-1);\n    await wait(()=>rejoined.list.includes(missed.seq),'ordered replay');\n    clients.push(rejoined);\n    const next=await publish();\n    await wait(()=>clients.every(c=>c.times.has(next.seq)),'ordered live after replay');\n    await wait(async()=>await total()===10,'aggregate viewers restored');\n    console.log('PASS ordered replay then live delivery; aggregate viewer count restored');\n    for(const c of clients) disconnect(c);\n    await wait(async()=>await total()===0,'all viewer leases removed');\n    console.log('PASS aggregate viewer count returns to zero');\n    // Test a stale lease as if a hub had died abruptly, without waiting 8 seconds.\n    await redis.hset(key,'expired-test',JSON.stringify({count:99,expires:0}));\n    assert.equal(await total(),0); assert.equal(await redis.hlen(key),0);\n    console.log('PASS stale viewer lease ignored and pruned');\n    console.log('G1 local isolated integration passed. Not a production load test.');\n  } finally {\n    for(const ws of sockets) ws.terminate();\n    sockets.clear();\n    if(gateway) await gateway.close();\n    for(const c of children) if(c.connected) c.send('stop');\n    await Promise.all(children.map(c=>c.exitCode!==null || c.signalCode!==null ? Promise.resolve() :\n      Promise.race([once(c,'exit'),pause(5000).then(()=>c.kill())])));\n    if(server) await new Promise(resolve=>server.close(resolve));\n    if(redis.status==='ready') await redis.del(key).catch(()=>{});\n    redis.disconnect();\n  }\n}\n",
  compose:
    '# Optional local-only overlay. Keep it out of the normal single-instance deployment.\nservices:\n  api-gateway:\n    environment:\n      REALTIME_SERVICE_PORTS: "4004,4008"\n    depends_on:\n      realtime-service-2:\n        condition: service_healthy\n  realtime-service-2:\n    image: kricbuzz-backend:local\n    pull_policy: never\n    env_file: [.env]\n    network_mode: service:edge\n    command: ["node", "built/realtime-service/main.js"]\n    environment:\n      REDIS_URL: redis://redis:6379\n      MATCH_SERVICE_URL: http://127.0.0.1:4002\n      REALTIME_SERVICE_PORT: "4008"\n      PORT: "4008"\n    depends_on:\n      edge:\n        condition: service_started\n      redis:\n        condition: service_healthy\n      match-service:\n        condition: service_healthy\n    init: true\n    stop_grace_period: 30s\n    healthcheck:\n      test: ["CMD-SHELL", "node -e \\"const s=require(\'net\').connect(4008,\'127.0.0.1\',()=>s.end());s.on(\'error\',()=>process.exit(1))\\""]\n      interval: 10s\n      timeout: 4s\n      retries: 10\n      start_period: 30s\n    restart: "on-failure:3"\n',
  docs: '# G1: dual WebSocket hubs\n\nThe gateway selects a local WebSocket upstream in round-robin order from\n`REALTIME_SERVICE_PORTS`. When unset, the existing single\n`REALTIME_SERVICE_PORT` (or port 4004) remains the default. Clients continue\nusing the same public /ws endpoint. No raw ports are added to the UI.\n\nEach hub subscribes independently to the same Redis match channels. Ordered\nreplay still uses the match service and the last received sequence. Each hub\nrenews a presence lease every two seconds; Redis atomically sums non-expired\nleases and removes expired ones. This counts connected sockets, not unique users.\nAn abruptly stopped hub\'s presence expires after eight seconds.\n\n## Isolated local integration test (Windows PowerShell)\n\nFrom services, after installing the project dependencies:\n\n```powershell\ndocker run --rm -d --name kricbuzz-scale-redis -p 127.0.0.1:6381:6379 redis:7-alpine\n$env:SCALE_TEST_REDIS_URL = "redis://127.0.0.1:6381"\npnpm run check:ws-scale\ndocker stop kricbuzz-scale-redis\nRemove-Item Env:SCALE_TEST_REDIS_URL\n```\n\nThe test boots two independent Node/Nest processes and a real gateway proxy,\nusing a local in-memory match-history fixture and isolated Redis. It asserts\n5+5 round-robin distribution, three sampled live balls delivered to all ten\nclients in under one second from Redis publish, recovery of an ordered missing\nball followed by a live ball, and accurate aggregate presence and expired\nlease cleanup. No Neon, Kafka, Clerk, or Gemini credentials are required.\nThis measures Redis-to-client latency, not end-to-end simulator-to-client\nlatency or production capacity.\n\n## Optional full stack\n\nIf the normal local Docker Compose stack is already configured and you want\ntwo hub containers in the full stack, run from services:\n\n```powershell\ndocker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.realtime-scale.yml up -d --build\ndocker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.realtime-scale.yml ps\n```\n\nThe overlay adds a second hub in the shared local network namespace and\nconfigures two upstreams. Leave the overlay out of the hosted demo. Both local\nupstreams should be healthy; round-robin is not a health-aware failover\nmechanism. A failed upstream may cause failed connection attempts; clients\nreconnect using their saved sequence cursor. Do not scale the existing\nsingle-process hosted demo horizontally without changing its event bus.\n',
};
const fs = require("node:fs");
const path = require("node:path");
const root = process.cwd();
const changes = new Map();
const read = (file) =>
  changes.has(file)
    ? changes.get(file)
    : fs.readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
function edit(file, before, after) {
  const s = read(file);
  if (s.split(before).length !== 2)
    throw Error("Unexpected source in " + file + " at " + before.slice(0, 100));
  changes.set(
    file,
    s.replace(before, () => after),
  );
}
function add(file, text) {
  if (fs.existsSync(path.join(root, file)) && read(file) !== text)
    throw Error("Would overwrite " + file);
  changes.set(file, text);
}
try {
  const gateway = "services/apps/api-gateway/src/ws-proxy.ts";
  const live = "services/apps/realtime-service/src/live-feed.ts";
  const chat = "services/apps/chat-service/src/main.ts";
  if (read(gateway).includes("from './realtime-ports'"))
    throw Error("G1 already installed.");
  add("services/libs/redis/src/viewers.ts", FILES.viewers);
  add("services/apps/api-gateway/src/realtime-ports.ts", FILES.ports);
  add("services/tests/integration/check-ws-scale.cjs", FILES.test);
  add("services/docker-compose.realtime-scale.yml", FILES.compose);
  edit(
    gateway,
    "import type { Duplex } from 'node:stream';",
    "import type { Duplex } from 'node:stream';\nimport { realtimePorts, roundRobin } from './realtime-ports';",
  );
  edit(
    gateway,
    "  private server!: Server;",
    "  private server!: Server;\n  private readonly selectPort = roundRobin(realtimePorts(process.env.REALTIME_SERVICE_PORTS, process.env.REALTIME_SERVICE_PORT || '4004'));",
  );
  edit(
    gateway,
    "port: Number(process.env.REALTIME_SERVICE_PORT || 4004),",
    "port: this.selectPort(),",
  );
  edit(
    live,
    "import Redis from 'ioredis';",
    "import Redis from 'ioredis';\nimport { randomUUID } from 'node:crypto';\nimport { VIEWERS_LUA, viewerKey } from '@app/redis/viewers';",
  );
  edit(
    live,
    "  private lastCounts = new Map<string, number>();",
    "  private lastCounts = new Map<string, number>();\n  private readonly instanceId = randomUUID();",
  );
  edit(
    live,
    `        const viewers = room.peers.size;
        if (!Array.from(room.peers).some((p) => p.ready)) continue;
        void this.counts
          .set('chat:viewers:' + id, String(viewers), 'EX', 8)
          .catch(() => undefined);
        if (this.lastCounts.get(id) !== viewers) {
          this.lastCounts.set(id, viewers);
          this.broadcast(
            room,
            JSON.stringify({ type: 'chat.viewers', matchId: id, viewers }),
          );
        }`,
    `        const local = Array.from(room.peers).filter(p => p.ready && p.ws.readyState === WebSocket.OPEN).length;
        void this.counts.eval(VIEWERS_LUA, 1, viewerKey(id), this.instanceId, local)
          .then(value => {
            if (this.rooms.get(id) !== room) return;
            const viewers = Number(value);
            if (this.lastCounts.get(id) !== viewers) {
              this.lastCounts.set(id, viewers);
              this.broadcast(room, JSON.stringify({ type: 'chat.viewers', matchId: id, viewers }));
            }
          }).catch(() => undefined);`,
  );
  edit(
    live,
    "        void this.counts.del('chat:viewers:' + id).catch(() => undefined);",
    "        void this.counts.eval(VIEWERS_LUA, 1, viewerKey(id), this.instanceId, 0).catch(() => undefined);",
  );
  edit(
    live,
    "  beforeApplicationShutdown() {",
    "  async beforeApplicationShutdown() {",
  );
  edit(
    live,
    `    for (const room of this.rooms.values()) {
      clearTimeout(room.timer);
      for (const p of room.peers) p.ws.terminate();
    }
    this.hub.close();
    clearInterval(this.presence);
    this.counts?.disconnect();`,
    `    clearInterval(this.presence);
    const removals: Promise<unknown>[] = [];
    for (const room of this.rooms.values()) {
      clearTimeout(room.timer);
      clearTimeout(room.lock);
      if (this.counts) removals.push(this.counts.eval(VIEWERS_LUA, 1, viewerKey(room.id), this.instanceId, 0).catch(() => undefined));
      for (const p of room.peers) p.ws.terminate();
    }
    this.hub.close();
    await Promise.all(removals);
    this.counts?.disconnect();`,
  );
  edit(
    chat,
    "import Redis from 'ioredis';",
    "import Redis from 'ioredis';\nimport { VIEWERS_LUA, viewerKey } from '@app/redis/viewers';",
  );
  edit(
    chat,
    "viewers: Number(await this.redis.get('chat:viewers:' + match)),",
    "viewers: Number(await this.redis.eval(VIEWERS_LUA, 1, viewerKey(match), '', 0)),",
  );
  const pkg = "services/package.json";
  const old = read(pkg),
    packageData = JSON.parse(old);
  if (packageData.scripts["check:ws-scale"])
    throw Error("Existing check:ws-scale script");
  // preserve original formatting and dependencies
  edit(
    pkg,
    '"check:ws":',
    '"check:ws-scale": "node tests/integration/check-ws-scale.cjs",\n    "check:ws":',
  );
  add("services/tests/integration/WS-SCALE.md", FILES.docs);
  for (const [f, value] of changes) {
    const full = path.join(root, f);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, value);
    console.log("Updated " + f);
  }
  console.log(
    "G1 installed. Default single upstream stays unchanged. No database migration or deployed changes.",
  );
} catch (e) {
  console.error("Installation stopped: " + e.message);
  process.exitCode = 1;
}
