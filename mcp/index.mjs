// Public, read-only MCP server. Runs in its own Neon project and never touches the database:
// it answers from the JSON file on the website, so no amount of traffic can disturb the collector.
const cfg = { data: process.env.DATA_URL, every: 3600e3 };
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const CAVEAT = 'Evidence is a one-time domain verification in public DNS. It does not prove a contract, seat numbers or current use, and missing evidence does not mean a company uses no AI.';
let cache, at = 0, loading;
async function data() {
  if (cache && Date.now() - at < cfg.every) return cache;
  loading ||= fetch(cfg.data, { signal: AbortSignal.timeout(20000) }).then(async (r) => { if (!r.ok) throw new Error(`data ${r.status}`); cache = await r.json(); at = Date.now(); })
    .catch((e) => { if (!cache) throw e; at = Date.now() - cfg.every + 300e3; }).finally(() => { loading = null; });
  await loading; return cache;
}
const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const TOOLS = [
  { name: 'lookup_company', title: 'Look up a company', description: 'Public evidence of AI use at one listed company, found by ticker, name or domain: AI vendors verified in its DNS (OpenAI, Anthropic, Cursor and others) with first-seen dates, AI crawlers blocked in robots.txt, llms.txt, and other software named in DNS.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Ticker (WMT), company name (Walmart) or domain (walmart.com)' } }, required: ['query'], additionalProperties: false } },
  { name: 'list_companies', title: 'List companies', description: 'Listed companies filtered by AI vendor or other software in their DNS, by a blocked AI crawler, by stock index or by country. Filters combine.',
    inputSchema: { type: 'object', properties: { vendor: { type: 'string', description: 'Vendor key such as openai, anthropic, cursor, atlassian; list_vendors shows all' }, blocks: { type: 'string', description: 'AI crawler such as GPTBot or ClaudeBot' }, index: { type: 'string', description: 'Such as S&P 500 or DAX' }, country: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }, additionalProperties: false } },
  { name: 'list_vendors', title: 'List vendors', description: 'How many listed companies name each AI or software vendor in their public DNS.', inputSchema: { type: 'object', properties: { ai_only: { type: 'boolean', default: true } }, additionalProperties: false } },
  { name: 'recent_changes', title: 'Recent changes', description: 'Newest dated changes: AI vendors added or removed, AI crawlers blocked or unblocked, llms.txt published or removed.', inputSchema: { type: 'object', properties: { since: { type: 'string', description: 'Date as YYYY-MM-DD' }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } }, additionalProperties: false } },
].map((t) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false } }));

export async function run(name, a = {}, d) {
  const cap = Math.min(Math.max(Number(a.limit) || 50, 1), 200), wrap = (x) => ({ ...x, data_from: d.updated, source: d.source, note: CAVEAT });
  if (name === 'lookup_company') {
    const q = norm(a.query).replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, ''); if (!q) throw new Error('query is empty');
    const rank = (c) => (norm(c.ticker) === q ? 0 : norm(c.name) === q || c.domain === q ? 1 : norm(c.name).startsWith(q) ? 2 : q.length > 2 && norm(c.name).includes(q) ? 3 : 9);
    const hits = d.companies.map((c) => [rank(c), c]).filter(([r]) => r < 9).sort((x, y) => x[0] - y[0]).map(([, c]) => c);
    return hits.length ? wrap({ company: hits[0], other_matches: hits.slice(1, 6).map((c) => `${c.name} (${c.ticker})`) }) : wrap({ company: null, message: 'Not among the companies we follow.' });
  }
  if (name === 'list_companies') {
    const v = a.vendor && norm(a.vendor), key = v && (d.vendors[v] ? v : Object.keys(d.vendors).find((k) => norm(d.vendors[k].name) === v) || v), b = a.blocks && norm(a.blocks), i = a.index && norm(a.index), l = a.country && norm(a.country);
    const hits = d.companies.filter((c) => (!key || c.ai.some((x) => x.vendor === key) || c.software.includes(key)) && (!b || c.blocks?.some((x) => norm(x) === b)) && (!i || c.indexes.some((x) => norm(x) === i)) && (!l || norm(c.country) === l));
    return wrap({ total: hits.length, companies: hits.slice(0, cap).map((c) => ({ name: c.name, ticker: c.ticker, country: c.country, ai: c.ai.map((x) => x.vendor), page: c.page })) });
  }
  if (name === 'list_vendors') return wrap({ companies_checked: d.companies.length, vendors: Object.entries(d.vendors).filter(([, v]) => v.ai || a.ai_only === false).map(([key, v]) => ({ key, ...v })) });
  if (name === 'recent_changes') { const c = d.changes.filter((x) => !a.since || x.date >= a.since); return wrap({ total: c.length, tracking_since: d.since, changes: c.slice(0, cap) }); }
  return null;
}
async function rpc(m) {
  const ok = (result) => ({ jsonrpc: '2.0', id: m.id, result }), err = (code, message) => ({ jsonrpc: '2.0', id: m?.id ?? null, error: { code, message } });
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(-32600, 'Invalid request');
  if (m.id === undefined) return null; // notification
  switch (m.method) {
    case 'initialize': return ok({ protocolVersion: PROTOCOLS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : PROTOCOLS[0], capabilities: { tools: {} }, serverInfo: { name: 'ai-footprint', title: 'AI Footprint', version: '1.0.0' }, instructions: `Which listed companies leave public traces of using AI, checked daily. ${CAVEAT}` });
    case 'ping': return ok({});
    case 'tools/list': return ok({ tools: TOOLS });
    case 'tools/call': try {
      const r = await run(m.params?.name, m.params?.arguments, await data()); if (!r) return err(-32602, 'Unknown tool');
      return ok({ content: [{ type: 'text', text: JSON.stringify(r) }], structuredContent: r });
    } catch (e) { return ok({ content: [{ type: 'text', text: `Sorry, that did not work: ${e.message}` }], isError: true }); }
    default: return err(-32601, 'Method not found');
  }
}
const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'cache-control': 'no-store' };
export default {
  async fetch(req) {
    if (process.env.PUBLIC !== 'yes') return new Response('Not available', { status: 404 });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
    if (req.method !== 'POST') return new Response('AI Footprint MCP server. Add this address to an AI assistant that supports MCP.', { status: new URL(req.url).pathname === '/' ? 200 : 405, headers: { ...H, allow: 'POST' } });
    if (Number(req.headers.get('content-length')) > 100000) return new Response('Too large', { status: 413, headers: H });
    let body; try { body = await req.json(); } catch { return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400, headers: H }); }
    const out = Array.isArray(body) ? (await Promise.all(body.slice(0, 20).map(rpc))).filter(Boolean) : await rpc(body);
    return !out || (Array.isArray(out) && !out.length) ? new Response(null, { status: 202, headers: H }) : Response.json(out, { headers: H });
  },
};
