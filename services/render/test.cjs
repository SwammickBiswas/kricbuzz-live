const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const project = 'kbsmoke' + Date.now();
function compose(args, input) {
  execFileSync(
    'docker',
    ['compose', '-p', project, '-f', 'smoke.yml', ...args],
    {
      cwd: __dirname,
      stdio: [input ? 'pipe' : 'inherit', 'inherit', 'inherit'],
      input,
    },
  );
}
try {
  compose(['up', '--build', '-d']);
  compose(
    ['exec', '-T', 'api', 'node', '-'],
    fs.readFileSync(__dirname + '/probe.cjs'),
  );
} catch (e) {
  console.error('Test failed', e.message);
  process.exitCode = 1;
  try {
    compose(['logs', '--tail', '35']);
  } catch {}
} finally {
  compose(['down', '--volumes', '--rmi', 'local']);
}
