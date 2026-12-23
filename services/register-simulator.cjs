const fs = require('node:fs');
const file = 'nest-cli.json';
const cfg = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const name = 'simulator-service',
  root = 'apps/' + name;
if (!cfg.projects) throw Error('Expected Nest monorepo');
if (!cfg.projects[name]) {
  fs.copyFileSync(file, file + '.before-simulator', fs.constants.COPYFILE_EXCL);
  cfg.projects[name] = {
    type: 'application',
    root,
    entryFile: 'main',
    sourceRoot: root + '/src',
    compilerOptions: { tsConfigPath: root + '/tsconfig.app.json' },
  };
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n');
}
console.log('Simulator registered');
