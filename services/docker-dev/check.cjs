const { execFileSync } = require('node:child_process');
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const fs = require('node:fs');
process.chdir(resolve(__dirname, '..'));
const { services: s } = JSON.parse(
  execFileSync('docker', ['compose', 'config', '--format', 'json'], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  }),
);
for (const k of ['kafka', 'redis']) {
  assert(
    s[k]?.healthcheck?.test && !s[k].healthcheck.disable,
    k + ' must have a Compose healthcheck',
  );
  assert(
    Object.keys(s[k].networks || {}).some((n) =>
      Object.hasOwn(s.edge?.networks || {}, n),
    ),
    'edge must share a network with ' + k,
  );
}
const cli = fs.readFileSync('nest-cli.json', 'utf8');
for (const [name, cfg] of Object.entries(s)) {
  if (cfg.network_mode !== 'service:edge') continue;
  assert(cli.includes('"' + name + '"'), name + ' missing from nest-cli.json');
  assert(
    fs.existsSync('apps/' + name + '/src/main.ts'),
    'Missing entry for ' + name,
  );
  console.log(name, cfg.environment.PORT);
}
assert(
  s.web && s['api-gateway'],
  'Check docker-compose.override.yml is loaded',
);
for (const k of [
  'DATABASE_URL',
  'REDIS_URL',
  'KAFKA_BROKERS',
  'MATCH_INTERNAL_KEY',
])
  assert(s['match-service'].environment[k], 'Missing ' + k);
assert(
  fs.existsSync('../web/package-lock.json'),
  'Restore the Next.js package-lock.json or run npm install --package-lock-only in web',
);
if (!s.web.environment.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)
  console.warn('Clerk sign-in key missing in web/.env.local');
console.log('Compose configuration OK. Run docker compose up -d --build');
