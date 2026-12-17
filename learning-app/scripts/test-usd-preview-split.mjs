import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const migration = name => readFileSync("supabase/migrations/" + name + ".sql","utf8");
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
insert into auth.users values (gen_random_uuid());
create table public.learning_courses(id bigint primary key, instructor_id uuid, price_currency text, price_amount numeric, status text, is_free boolean, is_limited_time_free boolean);
insert into learning_courses values(1,gen_random_uuid(),'NGN',15000,'published',false,false);
create table learning_commercial_terms(version text primary key, commission_basis_points integer, active boolean, scope_type text, course_id bigint, instructor_id uuid, effective_at timestamp, id serial);
insert into learning_commercial_terms values ('default',2000,true,'platform',null), ('override',1250,true,'course',1);
`);
await db.exec(migration("20260903000000_add_commercial_allocation_instructor_earnings_foundation").match(/create or replace function public\.resolve_learning_commercial_terms_version[^]*?end;\$function\$;/i)[0]);
await db.exec(migration("20261217030000_test_usd_course_quotes"));
const save = async () => (await db.query(`insert into learning_test_usd_quotes(learner_id,course_id,ngn_kobo,usd_cents,ngn_per_usd,observed_at,expires_at)
select id,1,1500000,1076,1394.54,now(),now()+interval '15 minutes' from auth.users where true
on conflict(learner_id,course_id) do update set expires_at=excluded.expires_at
returning platform_cents::int, instructor_cents::int`)).rows[0];
assert.deepEqual(await save(), {platform_cents:135,instructor_cents:941});
await db.exec("update learning_commercial_terms set active=false where version='override'");
assert.deepEqual(await save(), {platform_cents:215,instructor_cents:861});
await db.exec("alter table learning_commercial_terms add column earnings_hold_days int default 14");
await db.exec(migration("20261217040000_test_usd_orders"));
const reserve = async () => (await db.query(`select (public.reserve_learning_test_usd_order(learner_id,course_id,usd_cents,expires_at)).reference as ref from learning_test_usd_quotes`)).rows[0].ref;
const ref = await reserve();
assert.equal(await reserve(), ref);
const paid = new Date().toISOString();
const capture = async (amount=1076, currency="USD", domain="test", status="success", tx="123", at=paid) =>
  (await db.query("select public.capture_learning_test_usd_order($1,$2,$3,$4,$5,$6,$7) as ok",
    [ref,tx,currency,domain,status,amount,at])).rows[0].ok;
for (const wrong of [[1075],[1077],[1076,"NGN"],[1076,"USD","live"],[1076,"USD","test","pending"]]) {
  await assert.rejects(capture(...wrong), /does not match/);
}
await assert.rejects(capture(1076,"USD","test","success","123","2001-01-01"), /does not match/);
await db.exec("delete from learning_test_usd_quotes");
assert.equal(await capture(),true);
assert.equal(await capture(),false);
assert.equal((await db.query("select * from learning_test_usd_enrollments")).rows.length,1);
await save();
await assert.rejects(reserve(), /already exists/);
await assert.rejects(capture(1076,"USD","test","success","456"), /Conflicting/);
assert.deepEqual((await db.query("select platform_cents::int, instructor_cents::int, held_until-paid_at=interval '14 days' as held from learning_test_usd_captures")).rows,
  [{platform_cents:215,instructor_cents:861,held:true}]);
console.log("PASS USD test reservation, mismatches, replay and protected split");
await db.exec("update learning_courses set price_amount=16000");
await assert.rejects(save(), /no rows/);
await db.close();
console.log("PASS USD preview commission override, rounding, refresh and price change");
