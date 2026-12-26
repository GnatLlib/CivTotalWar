// Bundles a measuring script and runs it on several cores: `node tools/run.mjs <command> [arguments]`.
// `nations` is a tournament between all armies (nations.ts); every other command is in balance.ts.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const nations = process.argv[2] === 'nations';
const script = nations ? 'nations' : 'balance';
const jobs = Number(process.env.JOBS ?? 6);
const out = mkdtempSync(join(tmpdir(), 'hexarch-'));
await build({
  configFile: false,
  logLevel: 'error',
  build: { ssr: `tools/${script}.ts`, outDir: out, emptyOutDir: false, minify: false },
});
const lines = [];
let failed = 0;
await Promise.all(
  Array.from(
    { length: jobs },
    (_, i) =>
      new Promise((done) => {
        const p = spawn(process.execPath, [
          join(out, `${script}.js`),
          String(i),
          String(jobs),
          ...process.argv.slice(2),
        ]);
        let text = '';
        p.stdout.on('data', (d) => (text += d));
        p.stderr.on('data', (d) => process.stderr.write(d));
        p.on('close', (code) => {
          failed ||= code;
          lines.push(...text.split('\n').filter(Boolean));
          done();
        });
      }),
  ),
);
rmSync(out, { recursive: true, force: true });
// Each line starts with its place in the list, so shards come back in order.
const at = (l) => Number(l.slice(0, l.indexOf('|')));
const text = lines.sort((a, b) => at(a) - at(b)).map((l) => l.slice(l.indexOf('|') + 1));
if (nations) summary(text.map((l) => JSON.parse(l)));
else for (const l of text) console.log(l);
process.exit(failed);

function summary(fights) {
  const names = [...new Set(fights.map((f) => f.a))],
    pct = (w, n) => `${n ? Math.round((100 * w) / n) : 0}%`.padStart(5);
  for (const era of ['early', 'classical', 'late', 'all']) {
    const l = fights.filter((f) => era === 'all' || f.era === era);
    if (!l.length) continue;
    const won = (x, y) =>
        l.filter((f) => (f.a === x && f.b === y && f.w === 0) || (f.b === x && f.a === y && f.w === 1))
          .length,
      met = (x, y) => l.filter((f) => (f.a === x && f.b === y) || (f.b === x && f.a === y)).length;
    console.log(
      `\n${era}: attackers win ${pct(l.filter((f) => f.w === 0).length, l.length).trim()}, ${Math.round(l.reduce((n, f) => n + f.t, 0) / l.length)} s on average, longest ${Math.max(...l.map((f) => f.t))} s`,
    );
    console.log(`${''.padEnd(10)}  all ${names.map((n) => n.slice(0, 5).padStart(5)).join(' ')}`);
    for (const x of names)
      console.log(
        `${x.padEnd(10)}${pct(
          names.reduce((n, y) => n + won(x, y), 0),
          names.reduce((n, y) => n + met(x, y), 0),
        )} ${names.map((y) => (x === y ? '    -' : pct(won(x, y), met(x, y)))).join(' ')}`,
      );
  }
}
