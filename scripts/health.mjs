// Red only when something has been stuck for more than three days: the data in git, or the site people see.
import { readFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync('config.json', 'utf8')), age = (d) => Math.floor((Date.now() - Date.parse(d)) / 864e5);
const day = JSON.parse(readFileSync('data/meta.json', 'utf8')).day; console.log(`data from ${day}, ${age(day)} days old`);
const live = cfg.public ? await fetch(`${cfg.origin}${cfg.base}/day.txt?${Date.now()}`, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.text() : null), () => null) : null;
console.log(live ? `live site from ${live.trim()}, ${age(live.trim())} days old` : 'live site not reachable');
process.exit(age(day) > 3 || (live && age(live.trim()) > 3) ? 1 : 0);
