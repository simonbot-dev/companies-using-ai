import { txtKey, txtStrings, spfKeys, mxKeys, robotsBlocked, isLlmsTxt, looksHtml } from './parse.mjs';
import { sql } from './db.mjs';

const UA = () => process.env.BOT_UA || 'AIFootprintBot/1.0';
const RESOLVERS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];

async function dns(name, type) {
  for (const base of RESOLVERS) try {
    const r = await fetch(`${base}?name=${name}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(8000) });
    if (r.ok) { const j = await r.json(); if (j.Status === 0 || j.Status === 3) return j; }
  } catch { /* next resolver */ }
  return null;
}

/** Text of a small file: {status, text}. Follows redirects, reads at most 512 KB. */
async function file(url) {
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA(), accept: 'text/plain,*/*;q=0.5' }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) { await r.body?.cancel(); return { status: r.status }; }
    let n = 0; const parts = [];
    for await (const c of r.body) { parts.push(c); n += c.length; if (n > 512000) break; }
    return { status: 200, text: Buffer.concat(parts).toString('utf8') };
  } catch (e) { return { status: e.name === 'TimeoutError' ? 'timeout' : 'unreachable' }; }
}
const viaWww = async (domain, path) => {
  const a = await file(`https://${domain}${path}`);
  return typeof a.status === 'string' ? file(`https://www.${domain}${path}`) : a;
};

export async function probe({ id, domain }) {
  const [txt, mx, rob] = await Promise.all([dns(domain, 'TXT'), dns(domain, 'MX'), viaWww(domain, '/robots.txt')]);
  const parts = {}, unmapped = [];
  if (txt?.Status === 0 && mx) {
    const strings = txtStrings(txt), keys = new Map();
    for (const s of strings) { const k = txtKey(s); if (k?.key) keys.set('txt' + k.key, ['txt', k.key]); else if (k) unmapped.push(k.unmapped); }
    parts.dns = { status: 'ok', keys: [...keys.values(), ...mxKeys(mx).map((k) => ['mx', k]), ...spfKeys(strings).map((k) => ['spf', k])] };
  } else parts.dns = { status: txt?.Status === 3 ? 'nxdomain' : 'failed' };

  // 404 means "no rules". 401/403/5xx, timeouts and HTML pages tell us nothing.
  let closed = false;
  if (rob.status === 200 && !looksHtml(rob.text)) {
    const keys = robotsBlocked(rob.text); closed = keys.includes('*') || robotsBlocked(rob.text, ['AIFootprintBot']).length > 0;
    parts.robots = { status: 'ok', keys: keys.map((k) => ['robots', k]) };
  } else if (rob.status === 404 || rob.status === 410) parts.robots = { status: 'ok', keys: [] };
  else parts.robots = { status: rob.status === 200 ? 'html' : String(rob.status) };

  if (closed) parts.llms = { status: 'disallowed' }; // we keep to their robots.txt
  else {
    const l = await viaWww(domain, '/llms.txt');
    if (l.status === 200) parts.llms = { status: 'ok', keys: isLlmsTxt(l.text) ? [['llms', 'llms.txt']] : [] };
    else if (l.status === 404 || l.status === 410) parts.llms = { status: 'ok', keys: [] };
    else parts.llms = { status: String(l.status) };
  }
  return { id, parts, unmapped: [...new Set(unmapped)] };
}

/** Daily job. Picks up where an earlier run stopped; a finished day is a no-op. */
export async function collect({ day, budgetMs = 13 * 60e3, parallel = 60, one = probe }) {
  const t0 = Date.now();
  const todo = await sql(`select c.id, c.domain from company c left join checked k on k.company_id=c.id and k.part='dns'
    where c.listed and (k.last_try is null or k.last_try < $1::date) order by k.last_try nulls first, c.id`, [day]);
  const [{ id: run }] = await sql(`insert into run(job, stats) values ('collect', $1::jsonb) returning id`, [JSON.stringify({ day, todo: todo.length })]);
  const stats = { day, todo: todo.length, done: 0, dns: 0, robots: 0, llms: 0 }, un = {};
  let note = null, ok = true;
  try {
    const good = (l, p) => l.filter((r) => r.parts[p].status === 'ok').length;
    let buf = [], saving = Promise.resolve(), failed = null;
    const save = (out) => async () => {
      if (failed) return;
      // Most DNS answers failing at once is our problem, not theirs: store nothing and let the next run try again.
      if (good(out, 'dns') < out.length * 0.7) throw new Error(`only ${good(out, 'dns')} of ${out.length} DNS checks worked`);
      await sql('select ingest($1::date, $2::jsonb)', [day, JSON.stringify(out.map(({ id, parts }) => ({ id, parts })))]);
      for (const r of out) for (const k of r.unmapped) un[k] = (un[k] || 0) + 1;
      stats.done += out.length; for (const p of ['dns', 'robots', 'llms']) stats[p] += good(out, p);
    };
    const flush = () => { const out = buf; buf = []; saving = saving.then(save(out)).catch((e) => { failed ||= e; }); };
    const worker = async () => { while (todo.length && !failed && Date.now() - t0 < budgetMs) { const r = await one(todo.shift()); buf.push(r); if (buf.length >= 200) flush(); } };
    await Promise.all(Array.from({ length: parallel }, worker));
    if (buf.length) flush();
    await saving; if (failed) throw failed;
    if (stats.done < stats.todo) { ok = false; note = `${stats.todo - stats.done} left for the next run`; }
    else {
      const [{ f }] = await sql('select finalize($1::date) as f', [day]); Object.assign(stats, f);
      if (stats.done) await sql(`insert into unmapped select key, value::int, $1::date, $1::date from jsonb_each_text($2::jsonb) where value::int >= 3
        on conflict (key) do update set companies=excluded.companies, last_seen=excluded.last_seen`, [day, JSON.stringify(un)]);
    }
  } catch (e) { ok = false; note = String(e.message).slice(0, 500); }
  stats.seconds = Math.round((Date.now() - t0) / 1000);
  await sql('update run set finished_at=now(), ok=$2, stats=$3::jsonb, note=$4 where id=$1', [run, ok, JSON.stringify(stats), note]);
  console.log('collect', ok, note, JSON.stringify(stats));
  return { ok, note, stats };
}
