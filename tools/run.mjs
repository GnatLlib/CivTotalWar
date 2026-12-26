// Bundles tools/balance.ts and runs it on several cores: `node tools/run.mjs <command> [arguments]`.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const jobs = Number(process.env.JOBS ?? 6);
const out = mkdtempSync(join(tmpdir(), 'hexarch-'));
await build({
  configFile: false,
  logLevel: 'error',
  build: { ssr: 'tools/balance.ts', outDir: out, emptyOutDir: false, minify: false },
});
const lines = [];
let failed = 0;
await Promise.all(
  Array.from(
    { length: jobs },
    (_, i) =>
      new Promise((done) => {
        const p = spawn(process.execPath, [
          join(out, 'balance.js'),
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
for (const l of lines.sort((a, b) => at(a) - at(b))) console.log(l.slice(l.indexOf('|') + 1));
process.exit(failed);
