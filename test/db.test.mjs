// Needs a throwaway Postgres: TEST_DATABASE_URL=postgres://... npm test
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sql, close } from '../core/db.mjs';
import { collect } from '../core/collect.mjs';
import { universe, assemble } from '../core/universe.mjs';
import { snapshot } from '../core/export.mjs';

const url = process.env.TEST_DATABASE_URL, skip = !url && 'no TEST_DATABASE_URL';
process.env.DATABASE_URL = url; process.env.PG_MODULE = 'pg';
const active = async () => (await sql(`select company_id||':'||kind||':'||key as s from signal where ended_on is null order by 1`)).map((r) => r.s);
const events = async () => (await sql(`select to_char(day,'MM-DD')||' '||company_id||' '||key||' '||change as e from event order by id`)).map((r) => r.e);
let world = {}; // id -> parts
const one = async ({ id }) => ({ id, unmapped: ['mystery'], parts: world[id] });
const ok = (...keys) => ({ status: 'ok', keys });
const day = (d, opt) => collect({ day: `2027-01-${String(d).padStart(2, '0')}`, one, ...opt });

before(async () => { if (skip) return;
  await sql('drop schema public cascade'); await sql('create schema public');
  await sql(readFileSync(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await sql(`insert into company(slug,name,ticker,exchange,domain) select 'c'||i,'C'||i,'T'||i,'NYSE','c'||i||'.com' from generate_series(1,30) i`);
  for (let i = 1; i <= 30; i++) world[i] = { dns: ok(['txt', 'openai'], ['mx', 'proofpoint']), robots: ok(), llms: ok() };
});
after(() => close());

test('first look is a baseline, not news', { skip }, async () => {
  const r = await day(1); assert.equal(r.ok, true, r.note); assert.equal(r.stats.done, 30);
  assert.equal((await active()).length, 60); assert.deepEqual(await events(), []);
  assert.equal((await day(1)).stats.done, 0, 'second run on the same day has nothing to do');
  assert.equal((await sql('select companies from unmapped'))[0].companies, 30);
});
test('a brand-new key is a baseline on its first day, an event later', { skip }, async () => {
  world[1].dns = ok(['txt', 'openai'], ['txt', 'anthropic'], ['mx', 'proofpoint']); await day(2);
  assert.deepEqual(await events(), []);
  world[2].dns = ok(['txt', 'openai'], ['txt', 'anthropic'], ['mx', 'proofpoint']); await day(3);
  assert.deepEqual(await events(), ['01-03 2 anthropic added']);
});
test('failed checks change nothing', { skip }, async () => {
  const keep = world[1].dns; world[1].dns = { status: 'failed' };
  for (const d of [4, 5, 6, 7]) await day(d);
  assert.ok((await active()).includes('1:txt:anthropic')); world[1].dns = keep;
});
test('one or two misses are forgiven, three good misses end a signal', { skip }, async () => {
  world[1].dns = ok(['txt', 'openai'], ['mx', 'proofpoint']); await day(8); await day(9);
  assert.ok((await active()).includes('1:txt:anthropic'));
  world[1].dns = ok(['txt', 'openai'], ['txt', 'anthropic'], ['mx', 'proofpoint']); await day(10);
  world[1].dns = ok(['txt', 'openai'], ['mx', 'proofpoint']); await day(11); await day(12); assert.ok((await active()).includes('1:txt:anthropic'));
  await day(13); assert.ok(!(await active()).includes('1:txt:anthropic'));
  assert.equal((await events()).at(-1), '01-11 1 anthropic removed');
});
test('mass disappearance is held back', { skip }, async () => {
  for (let i = 1; i <= 30; i++) world[i].dns = ok(['mx', 'proofpoint']);
  await day(14); await day(15); const r = await day(16);
  assert.ok(r.stats.held.some((h) => h.key === 'openai' && h.n === 30), JSON.stringify(r.stats));
  assert.equal((await active()).filter((s) => s.endsWith('openai')).length, 30);
  for (let i = 1; i <= 30; i++) world[i].dns = ok(['txt', 'openai'], ['mx', 'proofpoint']); await day(17);
});
test('broken DNS on our side stores nothing and the day is retried', { skip }, async () => {
  const keep = structuredClone(world); for (let i = 1; i <= 15; i++) world[i].dns = { status: 'failed' };
  const r = await day(18); assert.equal(r.ok, false); assert.match(r.note, /only 15 of 30/);
  world = keep; assert.equal((await day(18)).stats.done, 30);
});
test('running out of time leaves the rest for the next run', { skip }, async () => {
  const r = await day(19, { budgetMs: 0 }); assert.equal(r.ok, false); assert.equal(r.stats.done, 0);
  assert.equal((await day(19)).ok, true);
});
test('snapshot has what the site needs', { skip }, async () => {
  const s = await snapshot(); assert.equal(s.companies.length, 30); assert.equal(s.last_day, '2027-01-19'); assert.equal(s.since, '2027-01-01'); assert.ok(s.events.length >= 2);
});

const sec = (n) => ({ fields: ['cik', 'name', 'ticker', 'exchange'], data: [...Array.from({ length: n }, (_, i) => [i + 1, `CO ${i}`, `T${i}`, 'NYSE']), [1, 'CO 0', 'T0-B', 'NYSE'], [99999, 'OTC', 'OTCX', 'OTC']] });
const wd = (n) => Array.from({ length: n }, (_, i) => ({ c: `http://www.wikidata.org/entity/Q${i + 1}`, cLabel: `Company ${i}`, cik: String(i + 1).padStart(10, '0'), site: `https://www.co${i}.com/`, countryLabel: 'United States' }));
test('company list: joins, keeps the main share class, drops OTC and items without a name', () => {
  const l = assemble(sec(3), [...wd(3), { c: 'x/Q50', cLabel: 'Q50', cik: '2', site: 'https://bad.com' }, { c: 'x/Q9', cLabel: 'Otc', cik: '99999', site: 'https://otc.com' }],
    [{ c: 'x/Q1', cLabel: 'Company 0', il: 'S&P 500', site: 'https://www.co0.com' }, { c: 'x/Q77', cLabel: 'Siemens', il: 'DAX', ticker: 'SIE', exLabel: 'Frankfurt Stock Exchange', site: 'https://siemens.com', countryLabel: 'Germany' }]);
  assert.equal(l.length, 4); const by = Object.fromEntries(l.map((c) => [c.name, c])); assert.deepEqual(by['Company 0'].indexes, ['S&P 500']); assert.equal(by['Company 0'].ticker, 'T0'); assert.equal(by.Siemens.slug, 'siemens-sie');
});
test('company list: home listing, own domain, reused tickers', () => {
  const s = { fields: ['cik', 'name', 'ticker', 'exchange'], data: [[7, 'MERCK & CO., INC.', 'MRK', 'NYSE'], [8, 'Newco Holdings', 'OLD', 'NYSE'], [9, 'EXXON MOBIL CORP', 'XOM', 'NYSE']] }, i = 'x/Q1', g = { c: i, cLabel: 'Infineon Technologies', il: 'DAX', countryLabel: 'Germany' };
  const l = assemble(s, [{ c: 'x/Q2', cLabel: 'Merck & Co.', cik: '7', site: 'https://www.msd.no' }, { c: 'x/Q2', cLabel: 'Merck & Co.', cik: '7', site: 'https://www.merck.com' }],
    [{ ...g, ticker: '1IFX', exLabel: 'Italian Stock Exchange', site: 'https://www.infineon.cn' }, { ...g, ticker: 'IFX', exLabel: 'Frankfurt Stock Exchange', site: 'https://www.infineon.com' }],
    [{ c: 'x/Q3', cLabel: 'Defunct Corp', ticker: 'OLD', exLabel: 'New York Stock Exchange', site: 'https://defunct.com' }, { c: 'x/Q4', cLabel: 'ExxonMobil', cik: '12345', ticker: 'XOM', exLabel: 'New York Stock Exchange', site: 'https://exxonmobil.com' }]);
  assert.deepEqual(l.map((c) => [c.name, c.ticker, c.exchange, c.domain]), [['Infineon Technologies', 'IFX', 'Frankfurt Stock Exchange', 'infineon.com'], ['Merck & Co.', 'MRK', 'NYSE', 'merck.com'], ['ExxonMobil', 'XOM', 'NYSE', 'exxonmobil.com']]);
});
test('company list refresh: bad source keeps the old list, a moved website needs two refreshes', { skip }, async () => {
  assert.equal((await universe(async () => [sec(10), wd(10), []])).ok, false);
  const good = await universe(async () => [sec(1200), wd(1200), []]); assert.equal(good.ok, true, good.note); assert.equal(good.stats.added, 1200); assert.equal(good.stats.left, 30);
  await sql(`insert into checked(company_id,part,first_ok) select id,'dns',current_date from company on conflict do nothing`);
  const moved = wd(1200); moved[5].site = 'https://new-home.com';
  await universe(async () => [sec(1200), moved, []]);
  assert.equal((await sql(`select domain from company where cik=6`))[0].domain, 'co5.com');
  await sql(`update company set pending_since = current_date - 30`);
  assert.equal((await universe(async () => [sec(1200), moved, []])).stats.moved, 1);
  assert.equal((await sql(`select domain from company where cik=6`))[0].domain, 'new-home.com');
});
test('a corrected website is followed at once and its signals start fresh, also on the same day', { skip }, async () => {
  const today = new Date().toISOString().slice(0, 10), id = (await sql('select id from company where cik=9'))[0].id, look = async ({ id: i }) => ({ id: i, unmapped: [], parts: { dns: ok(['txt', i === id ? 'cursor' : 'zoom']), robots: ok(), llms: ok() } });
  await sql(`update checked set first_ok=null, last_ok=null, last_try=null`);
  assert.equal((await collect({ day: today, one: look })).ok, true);
  const rows = wd(1200), s = sec(1200); s.data[8][2] = 'NFLX'; assert.equal((await universe(async () => [s, rows, []])).stats.moved, 1);
  assert.equal((await sql('select domain from company where id=$1', [id]))[0].domain, 'netflix.com');
  assert.equal((await sql('select count(*)::int n from signal where company_id=$1 and ended_on is null', [id]))[0].n, 0);
  const r = await collect({ day: today, one: look }); assert.equal(r.stats.done, 1);
  assert.deepEqual(await sql('select key, baseline from signal where company_id=$1 and ended_on is null', [id]), [{ key: 'cursor', baseline: true }]);
});
test('no result gets lost when many checks overlap', { skip }, async () => {
  const slow = async ({ id }) => { await new Promise((r) => setTimeout(r, (id * 7) % 23)); return { id, unmapped: [], parts: { dns: ok(['txt', 'zoom']), robots: ok(), llms: ok() } }; };
  const r = await collect({ day: '2099-01-01', one: slow }); assert.equal(r.ok, true, r.note); assert.equal(r.stats.done, r.stats.todo); assert.ok(r.stats.todo > 1000);
  assert.equal((await sql(`select count(*)::int n from checked where part='dns' and last_ok='2099-01-01'`))[0].n, r.stats.todo);
});
