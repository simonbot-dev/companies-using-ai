// Which companies we follow: current US listings from the SEC, joined by CIK with Wikidata (CC0) for the website,
// plus members of large non-US indexes from Wikidata.
import { apex, slugify } from './parse.mjs';
import { sql } from './db.mjs';

const UA = () => process.env.SOURCE_UA || 'companies-using-ai/1.0 (open data research)';
const INDEXES = ['DAX', 'MDAX', 'SDAX', 'TecDAX', 'FTSE 100 Index', 'FTSE 250 Index', 'CAC 40', 'AEX index', 'Swiss Market Index', 'EURO STOXX 50', 'IBEX 35', 'FTSE MIB',
  'OMX Stockholm 30', 'OMX Helsinki 25', 'OMX Copenhagen 20', 'BEL 20', 'Austrian Traded Index', 'Nikkei 225', 'Hang Seng Index', 'S&P/ASX 200', 'S&P/TSX 60', 'BSE SENSEX', 'NIFTY 50', 'S&P 500', 'NASDAQ-100', 'Dow Jones Industrial Average'];
const LABELS = 'SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul,de,fr". }';
const Q_CIK = `SELECT ?c ?cLabel ?cik ?site ?countryLabel ?industryLabel WHERE { ?c wdt:P5531 ?cik; wdt:P856 ?site. MINUS { ?c wdt:P576 ?gone } OPTIONAL { ?c wdt:P17 ?country } OPTIONAL { ?c wdt:P452 ?industry } ${LABELS} }`;
const Q_US = `SELECT ?c ?cLabel ?site ?ticker ?exLabel ?countryLabel ?industryLabel WHERE { VALUES ?ex { wd:Q13677 wd:Q82059 } ?c p:P414 ?l. ?l ps:P414 ?ex; pq:P249 ?ticker. FILTER NOT EXISTS { ?l pq:P582 ?e }
 ?c wdt:P856 ?site. MINUS { ?c wdt:P5531 ?cik } MINUS { ?c wdt:P576 ?gone } OPTIONAL { ?c wdt:P17 ?country } OPTIONAL { ?c wdt:P452 ?industry } ${LABELS} }`;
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

const HOME = { Germany: /Frankfurt|Deutsche B|Xetra/, 'United Kingdom': /London/, France: /Paris/, Switzerland: /Swiss|SIX/, Netherlands: /Amsterdam/, Belgium: /Brussels/, Spain: /Madrid|Bolsa/, Italy: /Ital/,
  Austria: /Wien|Vienna/, Sweden: /Stockholm/, Finland: /Helsinki/, Denmark: /Copenhagen/, Japan: /Tokyo/, Australia: /Australian/, Canada: /Toronto/, India: /India|Bombay|BSE/, "People's Republic of China": /Hong Kong/, 'Hong Kong': /Hong Kong/ };
const EX = { 'New York Stock Exchange': 'NYSE', NASDAQ: 'Nasdaq', 'Nasdaq Stock Market': 'Nasdaq', 'Nasdaq Stockholm AB': 'Nasdaq Stockholm', 'Nasdaq Helsinki Ltd': 'Nasdaq Helsinki', 'Swiss Stock Exchange': 'SIX Swiss Exchange',
  'Wiener Boerse AG': 'Vienna Stock Exchange', 'Italian Stock Exchange': 'Borsa Italiana', 'Deutsche Börse': 'Frankfurt Stock Exchange', 'Amsterdam Stock Exchange': 'Euronext Amsterdam', 'New Zealand Exchange Ltd': 'New Zealand Exchange' };
// Wikidata names an old or regional address for these; corrected by hand.
const SITE = { NFLX: 'netflix.com', PINS: 'pinterest.com', VET: 'vermilionenergy.com', XPEV: 'xpeng.com', FOXF: 'ridefox.com', IPGP: 'ipgphotonics.com', TAK: 'takeda.com', IONQ: 'ionq.com', GL: 'globelifeinsurance.com', DINO: 'hfsinclair.com', WEC: 'wecenergygroup.com', DOC: 'healthpeak.com' };
const first = (name) => slugify(name.replace(/^the /i, '')).split('-')[0];
const agree = (a, b) => { const [x, y] = [a, b].map((s) => slugify(s.replace(/^the /i, '')).replace(/-/g, '')); let i = 0; while (i < x.length && x[i] === y[i]) i++; return i >= 5 || first(a) === first(b); };
const best = (list, cost) => list.reduce((a, b) => (cost(b) < cost(a) ? b : a));

/** Pure: source rows -> companies */
export function assemble(sec, ...sources) {
  const col = Object.fromEntries(sec.fields.map((f, i) => [f, i])), byCik = new Map(), byTicker = new Map();
  for (const r of sec.data) {
    const exchange = r[col.exchange], cik = Number(r[col.cik]), ticker = String(r[col.ticker]);
    if (!['Nasdaq', 'NYSE', 'CBOE'].includes(exchange)) continue;
    if (!byCik.has(cik)) byCik.set(cik, { cik, ticker, exchange, sec: r[col.name] }); // the SEC lists the main share class first
    byTicker.set(ticker, byCik.get(cik));
  }
  const items = new Map(), popular = {};
  for (const r of sources.flat()) {
    const qid = r.c.split('/').pop(), d = apex(r.site); if (!d || /^Q\d+$/.test(r.cLabel)) continue;
    if (!items.has(qid)) items.set(qid, { qid, name: r.cLabel, domains: new Set(), industries: new Set(), indexes: new Set(), listings: [], country: null, us: null });
    const o = items.get(qid), ex = EX[r.exLabel] || r.exLabel;
    o.domains.add(d); if (r.il) o.indexes.add(r.il); o.country ||= r.countryLabel || null;
    if (r.industryLabel && !/^Q\d+$|Classification/.test(r.industryLabel)) o.industries.add(r.industryLabel);
    if (r.ticker) o.listings.push({ ticker: r.ticker, exchange: ex });
    if (r.cik) o.us ||= byCik.get(Number(r.cik)) || null;
    // Tickers get reused, so a ticker alone only counts when the names agree too.
    const t = !byCik.has(Number(r.cik)) && /^(NYSE|Nasdaq)$/.test(ex) && byTicker.get(r.ticker); if (t && agree(t.sec, r.cLabel)) o.us ||= t;
  }
  for (const o of items.values()) for (const i of o.industries) popular[i] = (popular[i] || 0) + 1;
  const out = [], taken = new Set();
  for (const o of [...items.values()].sort((a, b) => b.indexes.size - a.indexes.size)) {
    const home = HOME[o.country], abroad = o.indexes.size ? o.listings.filter((l) => l.exchange && !/^(NYSE|Nasdaq)$/.test(l.exchange)) : [];
    const list = o.us || (abroad.length && best(abroad, (l) => (home?.test(l.exchange) ? 0 : /OTC/.test(l.exchange) ? 2 : 1))); if (!list) continue;
    const key = o.us ? `c${o.us.cik}` : o.qid; if (taken.has(key)) continue; taken.add(key);
    const f = first(o.name), fixed = o.us && SITE[o.us.ticker], domain = fixed || best([...o.domains], (d) => (d.replace(/-/g, '').startsWith(f) ? 0 : 1000) + (d.endsWith('.com') ? 0 : 100) + d.length);
    out.push({ slug: slugify(`${o.name} ${list.ticker}`), name: o.name, ticker: list.ticker, exchange: list.exchange, cik: list.cik ?? null, qid: o.qid, domain, trusted: !!fixed, country: o.country,
      industry: o.industries.size ? best([...o.industries], (i) => -popular[i]) : null, indexes: [...o.indexes].sort() });
  }
  return out;
}

export const load = async () => [await get('https://www.sec.gov/files/company_tickers_exchange.json'), await sparql(Q_CIK), await sparql(Q_IDX), await sparql(Q_US)];

export async function universe(src = load) {
  const [{ id: run }] = await sql(`insert into run(job) values ('universe') returning id`);
  let ok = true, note = null, stats = {};
  try {
    const [sec, ...rows] = await src();
    const list = assemble(sec, ...rows);
    stats = { sec: sec.data.length, wikidata: rows.map((r) => r.length), companies: list.length };
    const [{ n }] = await sql('select count(*)::int n from company where listed');
    if (list.length < Math.max(1000, n * 0.9)) throw new Error(`only ${list.length} companies, had ${n}: kept the old list`);
    const [{ u }] = await sql('select upsert_companies($1::jsonb) as u', [JSON.stringify(list)]);
    Object.assign(stats, u);
  } catch (e) { ok = false; note = String(e.message).slice(0, 500); }
  await sql('update run set finished_at=now(), ok=$2, stats=$3::jsonb, note=$4 where id=$1', [run, ok, JSON.stringify(stats), note]);
  console.log('universe', ok, note, JSON.stringify(stats));
  return { ok, note, stats };
}
