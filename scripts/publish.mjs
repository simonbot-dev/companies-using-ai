// Puts _site on the gh-pages branch (one commit, no history) and tells search engines what changed. While config.json says it is not public, it only goes to the preview branch.
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, copyFileSync } from 'node:fs';
const cfg = JSON.parse(readFileSync('config.json', 'utf8'));
const branch = cfg.public ? 'gh-pages' : 'preview'; // GitHub Pages serves gh-pages only
if (!existsSync('_site/index.html')) { console.log('no new build, the site stays as it is'); process.exit(); }
const sh = (c, cwd) => execSync(c, { cwd, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim(), remote = sh('git remote get-url origin');
if (cfg.public) try { sh('git push -q origin --delete preview'); } catch { /* already gone */ }
else copyFileSync('dist/export.json', '_site/export.json');
sh('git init -q -b gh-pages . && git add -A && git -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" commit -qm "Site"', '_site');
sh(`git push -qf "${remote}" gh-pages:${branch}`, '_site');
console.log(`built site is on ${branch}`);
if (cfg.public) { // the push usually starts a Pages build, but GitHub does not promise that for a workflow's own token: ask for one if none came
  const sha = sh('git rev-parse HEAD', '_site'), pages = (path, method = 'GET') => fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/pages/${path}`, { method, headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' } }).catch((e) => ({ status: e.name, json: () => ({}) }));
  await new Promise((r) => setTimeout(r, 30000));
  const latest = await (await pages('builds/latest')).json();
  if (latest.commit === sha) console.log(`Pages build ${latest.status}`);
  else { const r = await pages('builds', 'POST'); console.log(r.ok ? 'Pages build requested' : `::warning::Pages build not started: ${r.status}`); }
}
if (cfg.public && cfg.indexnow) {
  const all = [...readFileSync('_site/sitemap.xml', 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), day = JSON.parse(readFileSync('data/meta.json', 'utf8')).day;
  const touched = new Set(readFileSync('data/changes.csv', 'utf8').split('\n').filter((l) => l.startsWith(day)).map((l) => l.split(',')[1].toLowerCase()));
  // Everything once a week, otherwise only hub pages and companies with news.
  const urls = new Date().getUTCDay() === 1 || process.env.ALL ? all : all.filter((u) => !u.includes('/company/') || touched.has(u.split('-').at(-1).replace('/', '')));
  await new Promise((r) => setTimeout(r, 90000)); // Pages needs a moment
  const live = await fetch(`${cfg.origin}${cfg.base}/${cfg.indexnow}.txt`).then((r) => r.ok, () => false);
  if (!live) { console.log('site not reachable yet, search engines are told next time'); process.exit(); }
  for (let i = 0; i < urls.length; i += 5000) {
    const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ host: new URL(cfg.origin).host, key: cfg.indexnow, keyLocation: `${cfg.origin}${cfg.base}/${cfg.indexnow}.txt`, urlList: urls.slice(i, i + 5000) }) }).catch((e) => ({ status: e.name }));
    console.log('IndexNow', r.status, urls.length, r.ok || !r.text ? '' : (await r.text()).slice(0, 300));
  }
}
