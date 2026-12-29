// Red only when something has been stuck for more than three days: the data in git, or the site people see.
import { readFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync('config.json', 'utf8')), age = (d) => Math.floor((Date.now() - Date.parse(d)) / 864e5);
const day = JSON.parse(readFileSync('data/meta.json', 'utf8')).day; console.log(`data from ${day}, ${age(day)} days old`);
const live = cfg.public ? await fetch(`${cfg.origin}${cfg.base}/day.txt?${Date.now()}`, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.text() : null), () => null) : null;
console.log(live ? `live site from ${live.trim()}, ${age(live.trim())} days old` : 'live site not reachable');
if (cfg.mcp) { // only a note in the log, the site does not depend on it
  const r = await fetch(cfg.mcp, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'lookup_company', arguments: { query: 'SAP' } } }), signal: AbortSignal.timeout(30000) }).then(async (r) => [r.status, (await r.text()).slice(0, 300)], (e) => [e.name]);
  console.log(r[0] === 200 && !/"isError":true|"error":/.test(r[1]) ? 'MCP server answers:' : '::warning::MCP server:', ...r);
}
process.exit(age(day) > 3 || (live && age(live.trim()) > 3) ? 1 : 0);
