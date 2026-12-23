const fs = require('node:fs'),
  assert = require('node:assert/strict');
const file = 'libs/database/prisma/schema.prisma';
let text = fs.readFileSync(file, 'utf8');
if (/model Simulation\s*\{/.test(text)) {
  assert(
    /predictionClosesAt\s+DateTime\?/.test(text) &&
      /simulation\s+Simulation\?/.test(text),
    'Check partially updated schema',
  );
  console.log('Schema additions already present');
} else {
  assert(
    !/predictionClosesAt|\bsimulation\s+Simulation/.test(text),
    'Check existing fields',
  );
  for (const [name, addition] of [
    ['Match', 'simulation Simulation?'],
    ['Over', 'predictionClosesAt DateTime? @db.Timestamptz(3)'],
  ]) {
    const pattern = new RegExp('model\\s+' + name + '\\s*\\{');
    assert(pattern.test(text), 'Missing ' + name);
    text = text.replace(pattern, (h) => h + '\n  ' + addition);
  }
  fs.copyFileSync(file, file + '.before-simulator', fs.constants.COPYFILE_EXCL);
  fs.writeFileSync(
    file,
    text + '\n' + fs.readFileSync('simulation.prisma', 'utf8'),
  );
  console.log(
    'Schema extended. Original saved as schema.prisma.before-simulator',
  );
}
