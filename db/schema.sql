-- Canonical store. Idempotent: safe to run again.
create table if not exists company (
  id int generated always as identity primary key,
  slug text not null unique,
  name text not null,
  ticker text not null,
  exchange text not null,
  cik int unique,
  qid text unique,
  domain text not null,
  pending_domain text,
  pending_since date,
  country text,
  industry text,
  indexes text[] not null default '{}',
  listed boolean not null default true,
  added_on date not null default current_date,
  updated_on date not null default current_date
);

alter table company add column if not exists pending_since date;

-- One row per uninterrupted sighting of a signal.
-- kind: txt | mx | spf | robots | llms
create table if not exists signal (
  company_id int not null references company(id),
  kind text not null,
  key text not null,
  first_seen date not null,
  last_seen date not null,
  baseline boolean not null,          -- already there when we first looked: no claim about the start date
  misses smallint not null default 0, -- consecutive good checks without it
  miss_since date,
  ended_on date,
  superseded boolean not null default false, -- closed because we changed the domain, not the company
  primary key (company_id, kind, key, first_seen)
);
create unique index if not exists signal_active on signal (company_id, kind, key) where ended_on is null;
create index if not exists signal_key on signal (kind, key);

create table if not exists event (
  id bigint generated always as identity primary key,
  day date not null,
  company_id int not null references company(id),
  kind text not null,
  key text not null,
  change text not null check (change in ('added','removed')),
  unique (day, company_id, kind, key, change)
);

-- Last good check per part; a failed check changes nothing here.
create table if not exists checked (
  company_id int not null references company(id),
  part text not null check (part in ('dns','robots','llms')),
  first_ok date,
  last_ok date,
  last_try date,
  last_status text,
  primary key (company_id, part)
);

create table if not exists run (
  id bigint generated always as identity primary key,
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  stats jsonb,
  note text
);

-- Imprint lines and the like. Kept here and not in git, so they can be changed or removed without leaving a trace in the history.
create table if not exists setting (key text primary key, value jsonb not null);

-- TXT names we saw but do not map to a vendor yet (names only, never values).
create table if not exists unmapped (
  key text primary key,
  companies int not null,
  first_seen date not null,
  last_seen date not null
);

create or replace function part_of(kind text) returns text language sql immutable as
$$ select case when kind in ('txt','mx','spf') then 'dns' else kind end $$;

-- rows: [{"id":1,"parts":{"dns":{"status":"ok","keys":[["txt","openai"],...]},"robots":{...},"llms":{...}}}]
-- Only status "ok" changes signals. Calling it twice for the same day is harmless.
create or replace function ingest(p_day date, p_rows jsonb) returns void language plpgsql as $$
begin
  create temp table if not exists t_chk (company_id int, part text, status text, fresh boolean, first boolean) on commit drop;
  create temp table if not exists t_sig (company_id int, kind text, key text) on commit drop;
  truncate t_chk; truncate t_sig;

  insert into t_chk
  select (r->>'id')::int, p.key, p.value->>'status',
         coalesce(c.last_ok < p_day, true), c.first_ok is null
  from jsonb_array_elements(p_rows) r
  cross join lateral jsonb_each(r->'parts') p
  left join checked c on c.company_id = (r->>'id')::int and c.part = p.key;

  insert into t_sig
  select distinct (r->>'id')::int, k->>0, k->>1
  from jsonb_array_elements(p_rows) r
  cross join lateral jsonb_each(r->'parts') p
  cross join lateral jsonb_array_elements(coalesce(p.value->'keys','[]')) k
  where p.value->>'status' = 'ok';

  update signal s set last_seen = p_day, misses = 0, miss_since = null
  from t_sig t
  where s.company_id = t.company_id and s.kind = t.kind and s.key = t.key and s.ended_on is null;

  -- New sightings. Baseline when it is the first good look at this company part,
  -- or when nobody was ever tracked with this key before today (new rule, not new adoption).
  with ins as (
    insert into signal (company_id, kind, key, first_seen, last_seen, baseline)
    select t.company_id, t.kind, t.key, p_day, p_day,
           c.first or not exists (select 1 from signal o where o.kind = t.kind and o.key = t.key and o.first_seen < p_day)
    from t_sig t join t_chk c on c.company_id = t.company_id and c.part = part_of(t.kind)
    where not exists (select 1 from signal s where s.company_id = t.company_id and s.kind = t.kind and s.key = t.key and s.ended_on is null)
    on conflict (company_id, kind, key, first_seen) do update set last_seen=excluded.last_seen, ended_on=null, superseded=false, misses=0, miss_since=null
    returning company_id, kind, key, baseline)
  insert into event (day, company_id, kind, key, change)
  select p_day, company_id, kind, key, 'added' from ins where not baseline
  on conflict do nothing;

  update signal s set misses = s.misses + 1, miss_since = coalesce(s.miss_since, p_day)
  from t_chk c
  where c.company_id = s.company_id and c.part = part_of(s.kind) and c.status = 'ok' and c.fresh
    and s.ended_on is null and s.last_seen < p_day
    and not exists (select 1 from t_sig t where t.company_id = s.company_id and t.kind = s.kind and t.key = s.key);

  insert into checked (company_id, part, first_ok, last_ok, last_try, last_status)
  select company_id, part, case when status='ok' then p_day end, case when status='ok' then p_day end, p_day, status from t_chk
  on conflict (company_id, part) do update set
    first_ok = coalesce(checked.first_ok, excluded.first_ok),
    last_ok = coalesce(excluded.last_ok, checked.last_ok),
    last_try = excluded.last_try,
    last_status = excluded.last_status;
end $$;

-- End signals missing in 3 good checks in a row. If too many of one key would end at once, hold them:
-- that is far more likely our mistake than theirs.
create or replace function finalize(p_day date) returns jsonb language plpgsql as $$
declare held jsonb; ended int;
begin
  create temp table if not exists t_end (company_id int, kind text, key text, first_seen date, miss_since date) on commit drop;
  truncate t_end;
  insert into t_end select company_id, kind, key, first_seen, miss_since from signal where ended_on is null and misses >= 3;

  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'key',key,'n',n)),'[]') into held from (
    select e.kind, e.key, count(*) n from t_end e group by 1,2
    having count(*) > greatest(5, 0.10 * (select count(*) from signal s where s.kind=e.kind and s.key=e.key and s.ended_on is null))) h;
  delete from t_end e using jsonb_array_elements(held) h where e.kind = h->>'kind' and e.key = h->>'key';

  update signal s set ended_on = e.miss_since from t_end e
  where s.company_id=e.company_id and s.kind=e.kind and s.key=e.key and s.first_seen=e.first_seen;
  get diagnostics ended = row_count;
  insert into event (day, company_id, kind, key, change)
  select miss_since, company_id, kind, key, 'removed' from t_end on conflict do nothing;
  return jsonb_build_object('ended', ended, 'held', held);
end $$;

-- Refresh of the company list. Nothing is ever deleted; a company that leaves the list is only marked.
-- A changed website must show up in two refreshes in a row before we follow it (Wikidata can be vandalised).
create or replace function upsert_companies(p jsonb) returns jsonb language plpgsql as $$
declare added int; moved int; gone int;
begin
  create temp table if not exists t_c (slug text, name text, ticker text, exchange text, cik int, qid text, domain text, country text, industry text, indexes text[], trusted boolean, id int) on commit drop;
  truncate t_c;
  insert into t_c select x->>'slug', x->>'name', x->>'ticker', x->>'exchange', (x->>'cik')::int, x->>'qid', x->>'domain', x->>'country', x->>'industry',
    array(select jsonb_array_elements_text(x->'indexes')), coalesce((x->>'trusted')::boolean, false) from jsonb_array_elements(p) x;
  update t_c t set id = c.id from company c where c.cik = t.cik;
  update t_c t set id = c.id from company c where t.id is null and c.qid = t.qid;

  update company c set name=t.name, ticker=t.ticker, exchange=t.exchange, country=t.country, industry=t.industry, indexes=t.indexes, listed=true, updated_on=current_date,
    pending_since = case when t.domain = c.domain then null when c.pending_domain = t.domain then c.pending_since else current_date end,
    pending_domain = case when t.domain = c.domain then null else t.domain end
  from t_c t where t.id = c.id;
  -- Never looked at yet: no history to protect, so take the new address and page name at once.
  update company c set domain=t.domain, slug=t.slug, pending_domain=null, pending_since=null from t_c t
  where t.id=c.id and not exists (select 1 from checked k where k.company_id=c.id) and not exists (select 1 from company o where o.slug=t.slug and o.id<>c.id)
    and not exists (select 1 from t_c u where u.slug=t.slug and u.qid<>t.qid);
  update company c set cik=t.cik from t_c t where t.id=c.id and c.cik is null and t.cik is not null and not exists (select 1 from company o where o.cik=t.cik);

  with m as (update company c set domain=t.domain, pending_domain=null, updated_on=current_date from t_c t
             where t.id=c.id and c.domain <> t.domain and (t.trusted or (c.pending_domain = t.domain and c.pending_since < current_date)) returning c.id),
       s as (update signal s set ended_on=current_date, superseded=true from m where s.company_id=m.id and s.ended_on is null),
       k as (update checked k set first_ok=null, last_ok=null, last_try=null from m where k.company_id=m.id)
  select count(*) into moved from m;

  insert into company (slug,name,ticker,exchange,cik,qid,domain,country,industry,indexes)
  select distinct on (slug) slug,name,ticker,exchange,cik,qid,domain,country,industry,indexes from t_c where id is null order by slug, cik nulls last
  on conflict do nothing;
  get diagnostics added = row_count;

  if (select count(*) from t_c) > 0 then
    update company c set listed=false, updated_on=current_date
    where c.listed and not exists (select 1 from t_c t where t.id=c.id or t.qid=c.qid or t.cik=c.cik);
    get diagnostics gone = row_count;
  end if;
  return jsonb_build_object('added', added, 'moved', moved, 'left', gone);
end $$;
