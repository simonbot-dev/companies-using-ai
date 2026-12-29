// Turns the raw export into what the pages need. Pure, so tests can feed it.
import { vendor, canon } from './vendors.mjs';
const NAMES = { 'FTSE 100 Index': 'FTSE 100', 'FTSE 250 Index': 'FTSE 250', 'AEX index': 'AEX', 'Swiss Market Index': 'SMI', 'Dow Jones Industrial Average': 'Dow Jones', 'NASDAQ-100': 'Nasdaq-100', 'Austrian Traded Index': 'ATX' };
export const SOFT = 3; // an unknown record name is shown as a vendor once this many companies carry it
export function model(x) {
  const companies = x.companies.map(([id, slug, name, ticker, exchange, cik, qid, domain, country, industry, indexes, listed]) =>
    ({ id, slug, name, ticker, exchange, cik, qid, domain, country, industry, indexes: indexes.map((i) => NAMES[i] || i), listed, parts: {}, ai: [], software: new Map(), bots: [], allBots: false, llms: null, events: [] }));
  const by = new Map(companies.map((c) => [c.id, c]));
  for (const [id, part, first, last, status] of x.checked || []) if (by.has(id)) by.get(id).parts[part] = { first, last, status };
  const merged = new Map(); // one entry per company, kind and product; the earliest sighting wins
  for (const [id, kind, raw, first, baseline, ended] of x.signals || []) if (!ended) { const key = kind === 'robots' ? raw : canon(raw), k = `${id}|${kind}|${key}`, o = merged.get(k); if (!o || first < o[3]) merged.set(k, [id, kind, key, first, baseline]); }
  const active = [...merged.values()], count = new Map();
  for (const [, kind, key] of active) if (kind === 'txt') count.set(key, (count.get(key) || 0) + 1);
  const shown = (key) => vendor(key).known || count.get(key) >= SOFT;
  for (const [id, kind, key, first, baseline] of active) {
    const c = by.get(id); if (!c) continue; const e = { key, first, baseline };
    if (kind === 'robots') { if (key === '*') c.allBots = e; else c.bots.push(e); } else if (kind === 'llms') c.llms = e;
    else if (kind === 'txt' && vendor(key).ai) c.ai.push({ ...e, ...vendor(key) });
    else if (shown(key)) { const v = vendor(key), o = c.software.get(v.name); if (o) { if (!o.via.includes(kind)) o.via.push(kind); } else c.software.set(v.name, { ...e, ...v, via: [kind] }); }
  }
  for (const c of companies) {
    c.ai.sort((a, b) => count.get(b.key) - count.get(a.key)); c.software = [...c.software.values()].sort((a, b) => a.name.localeCompare(b.name));
    c.checked = !!c.parts.dns?.last; c.notable = c.ai.length > 0 || c.bots.length > 0 || !!c.llms;
  }
  const live = companies.filter((c) => c.listed && c.checked);
  const events = (x.events || []).map(([day, id, kind, key, change]) => ({ day, c: by.get(id), kind, key: kind === 'robots' ? key : canon(key), change }))
    .filter((e) => e.c && (e.kind === 'robots' || e.kind === 'llms' || (e.kind === 'txt' && shown(e.key))));
  for (const e of events) e.c.events.push(e);
  const vendors = new Map();
  for (const c of live) for (const v of [...c.ai, ...c.software]) { if (!vendors.has(v.key)) vendors.set(v.key, { ...vendor(v.key), list: [] }); vendors.get(v.key).list.push({ c, e: v }); }
  const bots = new Map(), readable = live.filter((c) => c.parts.robots?.last);
  for (const c of readable) for (const b of c.bots) { if (!bots.has(b.key)) bots.set(b.key, []); bots.get(b.key).push({ c, e: b }); }
  const indexes = new Map();
  for (const c of live) for (const i of c.indexes) { if (!indexes.has(i)) indexes.set(i, []); indexes.get(i).push(c); }
  const desc = (m, n) => [...m.entries()].sort((a, b) => n(b[1]) - n(a[1]));
  return { since: x.since, day: x.last_day, live, readable, llmsReadable: live.filter((c) => c.parts.llms?.last), events,
    vendors: desc(vendors, (v) => v.list.length).map(([, v]) => v), bots: desc(bots, (l) => l.length),
    indexes: desc(indexes, (l) => l.length).filter(([, l]) => l.length >= 15), withAi: live.filter((c) => c.ai.length) };
}
/** Is today's export plausible next to the last one we published? Returns a reason to refuse, or null. */
export function implausible(m, last) {
  if (!m.live.length || !m.day) return 'empty export';
  if (!last) return null;
  if (m.day < last.day) return `older than what is online (${m.day} < ${last.day})`;
  if (m.live.length < last.companies * 0.9) return `companies fell from ${last.companies} to ${m.live.length}`;
  if (m.withAi.length < last.withAi * 0.85) return `companies with AI evidence fell from ${last.withAi} to ${m.withAi.length}`;
  return null;
}
