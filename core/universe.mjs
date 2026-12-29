// Which companies we follow: current US listings from the SEC, joined by CIK with Wikidata (CC0) for the website,
// plus members of large non-US indexes from Wikidata.
import { apex, slugify } from './parse.mjs';
import { sql } from './db.mjs';

const UA = () => process.env.SOURCE_UA || 'companies-using-ai/1.0 (open data research)';
const INDEXES = ['DAX', 'MDAX', 'SDAX', 'TecDAX', 'FTSE 100 Index', 'FTSE 250 Index', 'CAC 40', 'AEX index', 'Swiss Market Index', 'EURO STOXX 50', 'IBEX 35', 'FTSE MIB',
  'OMX Stockholm 30', 'OMX Helsinki 25', 'OMX Copenhagen 20', 'BEL 20', 'Austrian Traded Index', 'Nikkei 225', 'Hang Seng Index', 'S&P/ASX 200', 'S&P/TSX 60', 'BSE SENSEX', 'NIFTY 50', 'S&P 500', 'NASDAQ-100', 'Dow Jones Industrial Average'];
const LABELS = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,de,fr". }';
const Q_CIK = `SELECT ?c ?cLabel ?cik ?site ?countryLabel ?industryLabel WHERE { ?c wdt:P5531 ?cik; wdt:P856 ?site. MINUS { ?c wdt:P576 ?gone } OPTIONAL { ?c wdt:P17 ?country } OPTIONAL { ?c wdt:P452 ?industry } ${LABELS} }`;
const Q_IDX = `SELECT ?c ?cLabel ?il ?site ?ticker ?exLabel ?countryLabel ?industryLabel ?cik WHERE {
 VALUES ?il { ${INDEXES.map((l) => `"${l}"@en`).join(' ')} } ?idx rdfs:label ?il. ?c p:P361 ?m. ?m ps:P361 ?idx. FILTER NOT EXISTS { ?m pq:P582 ?e } ?c wdt:P856 ?site.
 OPTIONAL { ?c p:P414 ?l. ?l ps:P414 ?ex; pq:P249 ?ticker. FILTER NOT EXISTS { ?l pq:P582 ?e2 } } OPTIONAL { ?c wdt:P17 ?country } OPTIONAL { ?c wdt:P452 ?industry } OPTIONAL { ?c wdt:P5531 ?cik } ${LABELS} }`;

async function get(url, init = {}) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { ...init, headers: { 'user-agent': UA(), ...init.headers }, signal: AbortSignal.timeout(120000) }).catch((e) => ({ ok: false, status: e.name }));
    if (r.ok) return r.json();
    if (i >= 3) throw new Error(`${new URL(url).hostname}: ${r.status}`);
    await new Promise((s) => setTimeout(s, 5000 * 2 ** i));
  }
}
const sparql = async (query) => (await get('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query }) }))
  .results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));

/** Pure: source rows -> companies */
export function assemble(sec, byCik, byIndex) {
  const col = Object.fromEntries(sec.fields.map((f, i) => [f, i])), us = new Map();
  for (const r of sec.data) {
    const ex = r[col.exchange]; if (!['Nasdaq', 'NYSE', 'CBOE'].includes(ex)) continue;
    const cik = Number(r[col.cik]), t = String(r[col.ticker]);
    if (!us.has(cik)) us.set(cik, { cik, ticker: t, exchange: ex }); // the SEC lists the main share class first
  }
  const out = new Map(), shortest = (a, b) => (!a ? b : !b ? a : b.length < a.length ? b : a);
  const add = (key, r, base) => {
    const d = apex(r.site), qid = r.c.split('/').pop(); if (!d || /^Q\d+$/.test(r.cLabel)) return;
    const o = out.get(key);
    if (!o) out.set(key, { ...base, qid, name: r.cLabel, domain: d, country: r.countryLabel || null, industry: r.industryLabel || null, indexes: r.il ? [r.il] : [] });
    else if (o.qid === qid) { o.domain = shortest(o.domain, d); if (r.il && !o.indexes.includes(r.il)) o.indexes.push(r.il);
      if (r.industryLabel && (!o.industry || r.industryLabel < o.industry)) o.industry = r.industryLabel; }
  };
  for (const r of byCik) { const u = us.get(Number(r.cik)); if (u) add('c' + u.cik, r, u); }
  const qidKey = new Map([...out].map(([k, v]) => [v.qid, k]));
  for (const r of byIndex) {
    const qid = r.c.split('/').pop(), u = r.cik && us.get(Number(r.cik));
    if (qidKey.has(qid)) add(qidKey.get(qid), r); else if (u) add('c' + u.cik, r, u);
    else if (r.ticker) add(qid, r, { cik: null, ticker: r.ticker, exchange: r.exLabel });
  }
  const seen = new Set(); // one item per Wikidata entity
  return [...out.values()].filter((o) => !seen.has(o.qid) && seen.add(o.qid)).map((o) => ({ ...o, industry: /^Q\d+$/.test(o.industry) ? null : o.industry, slug: slugify(`${o.name} ${o.ticker}`), indexes: o.indexes.sort() }));
}

export const load = async () => [await get('https://www.sec.gov/files/company_tickers_exchange.json'), await sparql(Q_CIK), await sparql(Q_IDX)];

export async function universe(src = load) {
  const [{ id: run }] = await sql(`insert into run(job) values ('universe') returning id`);
  let ok = true, note = null, stats = {};
  try {
    const [sec, a, b] = await src();
    const list = assemble(sec, a, b);
    stats = { sec: sec.data.length, wikidata: a.length, index: b.length, companies: list.length };
    const [{ n }] = await sql('select count(*)::int n from company where listed');
    if (list.length < Math.max(1000, n * 0.9)) throw new Error(`only ${list.length} companies, had ${n}: kept the old list`);
    const [{ u }] = await sql('select upsert_companies($1::jsonb) as u', [JSON.stringify(list)]);
    Object.assign(stats, u);
  } catch (e) { ok = false; note = String(e.message).slice(0, 500); }
  await sql('update run set finished_at=now(), ok=$2, stats=$3::jsonb, note=$4 where id=$1', [run, ok, JSON.stringify(stats), note]);
  console.log('universe', ok, note, JSON.stringify(stats));
  return { ok, note, stats };
}
