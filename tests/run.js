// Prepares the test copies, runs every test file, and fails if any check fails.
const { spawnSync } = require('child_process');
const node = f => spawnSync(process.execPath, [f], { cwd: __dirname, encoding: 'utf8' });
let pass = 0, total = 0, bad = false;
const prep = node('prepare.js');
if (prep.status !== 0) { console.error(prep.stderr); process.exit(1); }
for (const f of ['test.js', 'test2.js', 'test3.js', 'test4.js', 'test5.js', 'test6.js']) {
  const r = node(f), m = r.stdout.match(/(\d+)\/(\d+) checks passed/);
  if (m) { pass += +m[1]; total += +m[2]; }
  if (!m || m[1] !== m[2] || r.status !== 0) bad = true;
  console.log(`${f.padEnd(9)} ${m ? m[0] : 'did not finish'}`);
  r.stdout.split('\n').filter(l => /^(FAIL|SKIP)/.test(l)).forEach(l => console.log('  ' + l));
  if (!m) console.log(r.stderr);
}
console.log(`\nTotal: ${pass}/${total} checks passed`);
process.exit(bad ? 1 : 0);
