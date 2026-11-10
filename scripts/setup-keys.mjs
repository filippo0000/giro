// Copia le chiavi dai file .txt del PC dentro .dev.vars (usato solo in locale, mai su GitHub).
// Non stampa mai le chiavi: dice solo quali ha trovato.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dirs = [resolve(root, '..'), 'C:\\platform-tools\\platform-tools'];
const files = { GEMINI_API_KEY: 'geminiapi.txt', TAVILY_API_KEY: 'tavily.txt', SERPER_API_KEY: 'serper.txt' };

const out = [];
for (const [name, file] of Object.entries(files)) {
  let key = null;
  for (const d of dirs) {
    const p = resolve(d, file);
    if (!existsSync(p)) continue;
    const tokens = readFileSync(p, 'utf8').match(/[A-Za-z0-9_\-.]{20,}/g) || [];
    key = tokens.sort((a, b) => b.length - a.length)[0] || null;
    if (key) break;
  }
  console.log(`${name}: ${key ? 'trovata' : 'NON trovata'}`);
  if (key) out.push(`${name}=${key}`);
}
writeFileSync(resolve(root, '.dev.vars'), out.join('\n') + '\n');
console.log('Scritto .dev.vars (file locale, ignorato da git).');
