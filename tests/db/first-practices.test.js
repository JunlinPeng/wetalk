/* Run the migration and the reporting query in an isolated PostgreSQL database. */
"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");

const sqlRoot = path.resolve(__dirname, "../../supabase");
function sql(file) {
  return readFileSync(path.join(sqlRoot, file), "utf8");
}
function account(n) {
  return "00000000-0000-4000-a000-" + String(n).padStart(12, "0");
}

test("each account contributes one first cloud save to the aggregate report", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create schema auth;
    create role anon;
    create role authenticated;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    create function public.set_updated_at() returns trigger language plpgsql as $$
      begin new.updated_at = now(); return new; end
    $$;
  `);
  await db.exec(sql("migrations/20261107_sessions.sql"));
  for (let n = 1; n <= 6; n++) {
    const metadata = n === 2 ? { wetalk_first_source: "student_group" } : {};
    await db.query("insert into auth.users values ($1, $2)", [account(n), metadata]);
  }
  await db.query(`insert into public.sessions (id, user_id, payload, created_at)
    values ('legacy', $1, '{}',
      (date_trunc('week', now() at time zone 'Asia/Shanghai') at time zone 'Asia/Shanghai') - interval '2 days')`, [account(4)]);
  const migration = readdirSync(path.join(sqlRoot, "migrations")).find(name => name.endsWith("_first_practice_sources.sql"));
  await db.exec(sql(path.join("migrations", migration)));

  async function signIn(n) {
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [account(n)]);
  }
  function claim(n, source) {
    return db.query("select public.claim_practice_source($1, $2)", [account(n), source]);
  }
  function save(n, id, source) {
    return db.query(`insert into public.sessions (id, user_id, payload) values ($1, $2, $3)
      on conflict (id) do update set payload = excluded.payload`,
    [id, account(n), source ? { wetalk_first_source: source } : {}]);
  }

  await signIn(1);
  await claim(1, "social");
  await claim(1, "student_group");
  await assert.rejects(claim(6, "social"));
  await save(1, "first", "student_group");
  await save(1, "first");
  await db.query("delete from public.sessions where id = 'first'");
  await save(1, "second");
  await signIn(2);
  await save(2, "signup-label", "social");
  await signIn(3);
  await save(3, "unknown", "unrecognized");
  await signIn(4);
  await db.query("delete from public.sessions where id = 'legacy'");
  await save(4, "returning");
  await signIn(5);
  await save(5, "interrupted-claim", "student_group");
  await signIn(6);
  await claim(6, "social"); // Signing up or visiting alone never counts.
  await assert.rejects(db.query("select * from public.practice_referrals"));
  await assert.rejects(db.query("select * from wetalk_reporting.weekly_first_practices"));

  await db.exec("reset role; set role wetalk_pilot_reader");
  const current = await db.query(`select source, first_practices::int as total
    from wetalk_reporting.weekly_first_practices
    where week_start = date_trunc('week', now() at time zone 'Asia/Shanghai')::date order by source`);
  assert.deepEqual(current.rows, [
    { source: "social", total: 1 }, { source: "student_group", total: 2 }, { source: "unknown", total: 1 }
  ]);
  const previous = await db.query(sql("weekly_first_practices.sql"));
  assert.deepEqual(previous.rows.map(row => Number(row.first_practices)), [0, 0, 1]);
  await assert.rejects(db.query("select user_id from public.practice_referrals"));
  await assert.rejects(db.query("select payload from public.sessions"));
});
