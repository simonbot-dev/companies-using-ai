// Runs behind boot.mjs, which has already checked the caller.
import { collect } from './collect.mjs';
import { universe } from './universe.mjs';
import { snapshot } from './export.mjs';
import { sql } from './db.mjs';
import schema from '../db/schema.sql';

const today = () => new Date().toISOString().slice(0, 10);
export default {
  async fetch(req) {
    const path = new URL(req.url).pathname;
    if (req.method === 'POST' && path === '/collect') return Response.json(await collect({ day: today() }));
    if (req.method === 'POST' && path === '/universe') {
      await sql(`do $migrate$ begin\n${schema}\nend $migrate$`);
      return Response.json(await universe());
    }
    if (req.method === 'GET' && path === '/export') return Response.json(await snapshot());
    return new Response('Not found', { status: 404 });
  },
};
