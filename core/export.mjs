import { sql } from './db.mjs';
/** Everything the site needs, in one compact answer */
export async function snapshot() {
  const [r] = await sql(`select json_build_object(
    'generated', to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'since', (select min(first_ok) from checked),
    'last_day', (select max(last_ok) from checked where part='dns'),
    'companies', (select json_agg(json_build_array(id,slug,name,ticker,exchange,cik,qid,domain,country,industry,indexes,listed) order by id) from company),
    'checked', (select json_agg(json_build_array(company_id,part,first_ok,last_ok,last_status) order by company_id, part) from checked),
    'signals', (select json_agg(json_build_array(company_id,kind,key,first_seen,baseline,ended_on) order by company_id,kind,key,first_seen) from signal where not superseded),
    'events', (select json_agg(json_build_array(day,company_id,kind,key,change) order by day desc, id desc) from event),
    'unmapped', (select json_agg(json_build_array(key,companies) order by companies desc) from (select * from unmapped order by companies desc limit 200) u),
    'runs', (select json_agg(json_build_object('job',job,'at',started_at,'ok',ok,'stats',stats,'note',note)) from (select * from run order by id desc limit 14) r),
    'imprint', (select value from setting where key='imprint'),
    'db_bytes', pg_database_size(current_database())) as x`);
  return r.x;
}
