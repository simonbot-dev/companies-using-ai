import test from 'node:test';
import assert from 'node:assert/strict';
const co = (name, ticker, domain, ai, extra = {}) => ({ name, ticker, domain, country: 'United States', indexes: ['S&P 500'], page: 'https://x/', ai: ai.map((vendor) => ({ vendor, first_seen: '2027-01-01', baseline: true })), blocks: [], software: [], ...extra });
const d = { updated: '2027-01-02', since: '2027-01-01', source: 'https://x/', vendors: { openai: { name: 'OpenAI', ai: true, companies: 1 }, zoom: { name: 'Zoom', ai: false, companies: 1 } },
  companies: [co('Walmart', 'WMT', 'walmart.com', ['openai']), co('Visa Inc.', 'V', 'visa.com', [], { blocks: ['GPTBot'], software: ['zoom'] }), co('Nestlé', 'NESN', 'nestle.com', [], { blocks: null, country: 'Switzerland', indexes: ['SMI'] })],
  changes: [{ date: '2027-01-02', ticker: 'WMT', name: 'Walmart', change: 'added', item: 'OpenAI domain verification' }] };
let down = false; const real = globalThis.fetch;
globalThis.fetch = async (u) => (String(u) === 'https://data.test/latest.json' ? (down ? new Response('', { status: 500 }) : Response.json(d)) : real(u));
process.env.DATA_URL = 'https://data.test/latest.json';
const app = (await import('../mcp/index.mjs')).default;
const post = async (body, raw) => { const r = await app.fetch(new Request('https://m/', { method: 'POST', body: raw ?? JSON.stringify(body) })); return [r.status, r.headers.get('content-type')?.includes('json') ? await r.json() : null]; };
const call = async (name, args) => (await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }))[1];
test('locked until switched on', async () => { assert.equal((await post({}))[0], 404); process.env.PUBLIC = 'yes'; });
test('handshake', async () => {
  const [, r] = await post({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }); assert.equal(r.result.protocolVersion, '2025-06-18'); assert.equal(r.id, 0);
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' }))[0], 202);
  assert.equal((await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }))[1].result.tools.length, 4);
  assert.equal((await post({ jsonrpc: '2.0', id: 3, method: 'nope' }))[1].error.code, -32601); assert.equal((await post(null, '{'))[0], 400); assert.equal((await post([]))[0], 202);
});
test('lookups', async () => {
  const c = async (q) => (await call('lookup_company', { query: q })).result.structuredContent.company?.ticker;
  assert.equal(await c('wmt'), 'WMT'); assert.equal(await c('V'), 'V'); assert.equal(await c('nestle'), 'NESN'); assert.equal(await c('https://www.walmart.com/ip'), 'WMT'); assert.equal(await c('Unknown Ltd'), undefined);
  assert.equal((await call('lookup_company', {})).result.isError, true);
});
test('lists and changes', async () => {
  const n = async (a) => (await call('list_companies', a)).result.structuredContent.total;
  assert.equal(await n({ vendor: 'OpenAI' }), 1); assert.equal(await n({ vendor: 'zoom' }), 1); assert.equal(await n({ blocks: 'gptbot' }), 1); assert.equal(await n({ index: 'smi' }), 1); assert.equal(await n({ vendor: 'openai', country: 'Switzerland' }), 0);
  assert.equal((await call('list_vendors', {})).result.structuredContent.vendors.length, 1); assert.equal((await call('recent_changes', { since: '2027-02-01' })).result.structuredContent.total, 0);
  assert.equal((await call('nope', {})).error.code, -32602);
});
