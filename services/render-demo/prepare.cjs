const fs = require('node:fs');
const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const write = (f, s) => fs.writeFileSync(f, s);
if (process.cwd() !== '/app' || !fs.existsSync('/app/.demo-build'))
  throw Error('Only run in the demo Docker build');
function patch(f, a, b) {
  const s = read(f);
  if (s.split(a).length !== 2)
    throw Error('Unexpected source in ' + f + ' at ' + a);
  write(
    f,
    s.replace(a, () => b),
  );
}
const root = 'apps/api-gateway/src/';
const auth = 'apps/auth-service/src/';
patch(
  auth + 'main.ts',
  'await app.listen(port);',
  "await app.listen(port, '127.0.0.1');",
);
patch(
  root + 'main.ts',
  'NestFactory.create(AppModule)',
  'NestFactory.create(AppModule, { rawBody: true })',
);
patch(
  auth + 'clerk-webhook.controller.ts',
  "@Controller('webhooks')",
  "import { Public } from '@app/common';\n@Public()\n@Controller('webhooks')",
);
patch(
  root + 'app.module.ts',
  '@Module({',
  "import { ClerkWebhookController } from '../../auth-service/src/clerk-webhook.controller';\n@Module({",
);
patch(
  root + 'app.module.ts',
  'controllers: [',
  'controllers: [ClerkWebhookController,',
);
patch('libs/database/src/database.service.ts', 'max: 5,', 'max: 2,');
const bus = 'libs/kafka/src/kafka.service.ts';
const orig = read(bus);
const schema = orig.slice(
  orig.indexOf('export const topics'),
  orig.indexOf('export type Handler'),
);
if (!schema.includes('export type Event'))
  throw Error('Missing event contract');
write(
  bus,
  "import { Injectable } from '@nestjs/common';\nimport { z } from 'zod';\n" +
    schema +
    read('render-demo/bus.txt'),
);
const order = [
  'auth-service',
  'prediction-service',
  'chat-service',
  'ai-service',
  'match-service',
  'realtime-service',
  'simulator-service',
  'api-gateway',
];
const imports = [];
for (const [i, name] of order.entries()) {
  const f = 'apps/' + name + '/src/main.ts';
  const fn = read(f).includes('async function bootstrap()')
    ? 'bootstrap'
    : 'start';
  patch(f, 'async function ' + fn + '()', 'export async function ' + fn + '()');
  patch(f, '  app.enableShutdownHooks();', '');
  const s = read(f);
  const end = /\n}\s*(?:void )?(?:bootstrap|start)\(\);\s*$/;
  if (!end.test(s)) throw Error('Unexpected entry ' + f);
  write(f, s.replace(end, '\n  return app;\n}\n'));
  const src =
    name === 'api-gateway' ? './gateway-entry' : '../../' + name + '/src/main';
  imports.push('import { ' + fn + ' as boot' + i + " } from '" + src + "';");
}
fs.renameSync(root + 'main.ts', root + 'gateway-entry.ts');
write(
  root + 'main.ts',
  imports.join('\n') +
    '\nconst boots=[' +
    order.map((_, i) => 'boot' + i).join(',') +
    '];\n' +
    read('render-demo/runner.txt'),
);
