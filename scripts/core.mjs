// Talks to the private Neon function from GitHub Actions: `ship` sends the bundle, `export` saves today's data.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const { ACTIONS_ID_TOKEN_REQUEST_URL: u, ACTIONS_ID_TOKEN_REQUEST_TOKEN: t } = process.env;
const CORE_URL = JSON.parse(readFileSync('config.json', 'utf8')).core; // answers only our schedule and this workflow
const { value } = await (await fetch(`${u}&audience=companies-using-ai`, { headers: { authorization: `Bearer ${t}` } })).json();
const call = async (path, init = {}) => {
  for (let i = 0; ; i++) {
    const r = await fetch(CORE_URL + path, { ...init, headers: { authorization: `Bearer ${value}` }, signal: AbortSignal.timeout(180000) }).catch((e) => ({ status: e.name, text: async () => String(e) }));
    if (r.ok) return r;
    if (i >= 3) throw new Error(`${path}: ${r.status} ${(await r.text()).slice(0, 300)}`);
    await new Promise((s) => setTimeout(s, 10000 * 2 ** i));
  }
};
if (process.argv[2] === 'ship') console.log(await (await call('/', { method: 'PUT', body: readFileSync('dist/app.mjs') })).text());
else try { const s = await (await call('/export')).text(); JSON.parse(s); mkdirSync('dist', { recursive: true }); writeFileSync('dist/export.json', s); console.log(`${s.length} bytes`); }
catch (e) { console.log(`::warning::No data today, the site stays as it is. ${e.message}`); } // the health step turns red if this lasts
