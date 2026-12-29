import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { model, implausible } from '../site/model.mjs';
const co = (id, name, t, idx = []) => [id, `c-${id}`, name, t, 'NYSE', id, `Q${id}`, `c${id}.com`, 'United States', 'banking', idx, true];
const day = '2027-01-05', first = '2027-01-01';
const x = { since: first, last_day: day, db_bytes: 1, runs: [], companies: [co(1, 'Evil <script>alert(1)</script> & "Co"', 'EVL', ['DAX']), co(2, 'Bravo', 'BRV'), co(3, 'Charlie', 'CHA'), co(4, 'Never checked', 'NEV')],
  checked: [1, 2, 3].flatMap((i) => ['dns', 'robots', 'llms'].map((p) => [i, p, first, day, 'ok'])),
  signals: [[1, 'txt', 'openai', first, true, null], [1, 'txt', 'ms', first, true, null], [1, 'txt', 'azure', first, true, null], [2, 'txt', 'anthropic', day, false, null], [2, 'robots', 'GPTBot', first, true, null], [3, 'txt', 'secretvendor', first, true, null], [3, 'txt', 'openai', first, true, '2027-01-04']],
  events: [[day, 2, 'txt', 'anthropic', 'added'], ['2027-01-04', 3, 'txt', 'openai', 'removed']] };
test('model: merges names, hides rare unknown records, drops ended and unchecked', () => {
  const m = model(x), by = Object.fromEntries(m.live.map((c) => [c.ticker, c]));
  assert.deepEqual(m.live.map((c) => c.ticker), ['EVL', 'BRV', 'CHA']); assert.deepEqual(by.EVL.ai.map((v) => v.key), ['openai']); assert.deepEqual(by.EVL.software.map((v) => v.name), ['Microsoft Azure']);
  assert.equal(by.CHA.ai.length, 0); assert.equal(by.CHA.software.length, 0); assert.equal(m.events.length, 2); assert.equal(m.withAi.length, 2);
});
test('implausible exports are refused', () => {
  const m = model(x), last = { day, companies: 3, withAi: 2 };
  assert.equal(implausible(m, last), null); assert.match(implausible(m, { ...last, day: '2027-01-06' }), /older/); assert.match(implausible(m, { ...last, companies: 100 }), /fell/); assert.match(implausible(m, { ...last, withAi: 50 }), /fell/); assert.ok(implausible(model({ companies: [] }), null));
});
test('build: every internal link exists, names are escaped, tokens never appear, bad data changes nothing', () => {
  const dir = mkdtempSync(`${tmpdir()}/cua-`); for (const f of ['site', 'config.json']) cpSync(new URL(`../${f}`, import.meta.url), `${dir}/${f}`, { recursive: true });
  const build = (d, ...a) => { writeFileSync(`${dir}/e.json`, JSON.stringify(d)); return execFileSync('node', ['site/build.mjs', 'e.json', 'out', ...a], { cwd: dir }).toString(); };
  build(x); const base = JSON.parse(readFileSync(`${dir}/config.json`, 'utf8')).base, get = (p) => readFileSync(`${dir}/out/${p}`, 'utf8');
  const seen = new Set(), queue = ['index.html'];
  while (queue.length) { const p = queue.pop(); if (seen.has(p)) continue; seen.add(p); if (!p.endsWith('.html')) continue; const s = get(p);
    assert.ok(!s.includes('<script>alert'), p); assert.ok(!/undefined|NaN|\[object/.test(s.replace(/<script>[\s\S]*?<\/script>/g, '')), p);
    for (const [, u] of s.matchAll(/href="([^"]+)"/g)) if (u.startsWith(base)) { let f = u.slice(base.length + 1).split('#')[0]; if (!f || f.endsWith('/')) f += 'index.html'; assert.ok(existsSync(`${dir}/out/${f}`), `${p} -> ${u}`); queue.push(f); } }
  assert.ok(seen.size > 15); for (const [, j] of get('company/c-1/index.html').matchAll(/ld\+json">(.*?)<\/script>/g)) JSON.parse(j);
  for (const l of [...get('sitemap.xml').matchAll(/<loc>[^<]*\/companies-using-ai\/([^<]*)<\/loc>/g)]) assert.ok(existsSync(`${dir}/out/${l[1]}index.html`), l[1]);
  assert.match(get('company/c-3/index.html'), /noindex/); JSON.parse(get('data/latest.json')); assert.match(get('feed.xml'), /Anthropic domain verification/);
  const before = get('index.html'); assert.match(build({ ...x, last_day: '2026-12-01' }), /Not publishing/); assert.equal(get('index.html'), before);
});
test('imprint: pages and footer links appear only when it is set, escaped and kept out of the data files', () => {
  const dir = mkdtempSync(`${tmpdir()}/cua-`); for (const f of ['site', 'config.json']) cpSync(new URL(`../${f}`, import.meta.url), `${dir}/${f}`, { recursive: true });
  const build = (d) => { writeFileSync(`${dir}/e.json`, JSON.stringify(d)); execFileSync('node', ['site/build.mjs', 'e.json', 'out'], { cwd: dir }); return readFileSync(`${dir}/out/index.html`, 'utf8'); };
  assert.ok(!build(x).includes('/imprint/')); assert.ok(!existsSync(`${dir}/out/imprint`));
  assert.ok(build({ ...x, imprint: ['Test <Name>', 'Teststr. 1', '00000 Teststadt'] }).includes('/imprint/'));
  const page = readFileSync(`${dir}/out/imprint/index.html`, 'utf8'); assert.match(page, /Test &lt;Name&gt;<br>Teststr\. 1<br>00000 Teststadt/); assert.match(page, /noindex/); assert.ok(existsSync(`${dir}/out/privacy/index.html`));
  for (const f of ['out/data/latest.json', 'out/data/companies.csv', 'data/meta.json', 'out/sitemap.xml']) assert.ok(!/Teststr|imprint/.test(readFileSync(`${dir}/${f}`, 'utf8')), f);
});
