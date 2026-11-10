// Carica le chiavi su Cloudflare come "segreti" (restano solo sul server) e crea il codice d'ingresso.
// Non stampa mai i valori. Il codice d'ingresso viene scritto in CODICE_INGRESSO.txt (file locale, non va su GitHub).
import { readFileSync, writeFileSync, existsSync, rmSync, mkdtempSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { randomInt } from 'node:crypto';
import { execSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vars = {};
for (const line of readFileSync(resolve(root, '.dev.vars'), 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i > 0) vars[line.slice(0, i).trim()] = line.slice(i + 1).trim();
}
const passFile = resolve(root, 'CODICE_INGRESSO.txt');
if (!existsSync(passFile)) {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  const code = 'giro-' + Array.from({ length: 8 }, () => abc[randomInt(abc.length)]).join('');
  writeFileSync(passFile, code + '\n');
}
const secrets = {
  GEMINI_API_KEY: vars.GEMINI_API_KEY, TAVILY_API_KEY: vars.TAVILY_API_KEY, SERPER_API_KEY: vars.SERPER_API_KEY,
  APP_PASSCODE: readFileSync(passFile, 'utf8').trim(),
};
for (const [k, v] of Object.entries(secrets)) if (!v) { console.error(`Manca ${k}: prima lancia "npm run keys"`); process.exit(1); }

const dir = mkdtempSync(join(tmpdir(), 'giro-'));
const tmp = join(dir, 'secrets.json');
try {
  writeFileSync(tmp, JSON.stringify(secrets));
  execSync(`npx wrangler secret bulk "${tmp}"`, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  console.log(`Caricati ${Object.keys(secrets).length} segreti: ${Object.keys(secrets).join(', ')}`);
  console.log('Il codice d\'ingresso è nel file CODICE_INGRESSO.txt');
} catch (e) {
  console.error('Caricamento non riuscito:', String(e.stderr || e.message).replace(/[A-Za-z0-9_\-]{30,}/g, '***').slice(-600));
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
