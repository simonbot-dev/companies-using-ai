// The only code deployed to Neon by hand. It lets in two callers, our own schedule and our own GitHub build, before anything
// touches the database, and runs the bundle that the build delivered last. So a push to main is the whole deployment.
import { createHash } from 'node:crypto';
import { sql } from './db.mjs';
import { fromOurRepo } from './oidc.mjs';

let live = {};
const load = async (code) => (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default;
export default {
  async fetch(req) {
    const cron = req.method === 'POST' && req.headers.get('x-neon-trigger-invocation-id'); // Neon strips this header from outside calls
    if (!cron && !(await fromOurRepo(req.headers.get('authorization')))) return new Response('Not available', { status: 404 });
    try {
      if (!cron && req.method === 'PUT') {
        const code = await req.text(), sha = createHash('sha256').update(code).digest('hex');
        if (typeof (await load(code)).fetch !== 'function') throw new Error('bundle has no fetch');
        await sql('create table if not exists bundle (sha text primary key, code text not null, at timestamptz not null default now())');
        await sql('insert into bundle values ($1,$2) on conflict (sha) do update set at=now()', [sha, code]);
        return Response.json({ sha });
      }
      const [b] = await sql('select sha from bundle order by at desc limit 1');
      if (live.sha !== b.sha) live = { sha: b.sha, app: await load((await sql('select code from bundle where sha=$1', [b.sha]))[0].code) };
      return await live.app.fetch(req);
    } catch (e) { console.error(e); return Response.json({ error: String(e.message) }, { status: 500 }); }
  },
};
