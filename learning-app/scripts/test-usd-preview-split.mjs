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
await db.exec(migration("20261217050000_test_usd_reconciliation"));
const event = async (id, kind, amount=1076, fee=0, currency="USD") =>
  (await db.query("select public.record_learning_test_usd_event($1,$2,$3,$4,$5,$6) as ok",
    [id,ref,kind,currency,amount,fee])).rows[0].ok;
const balance = async () => (await db.query("select * from learning_test_usd_reconciliation")).rows[0];
assert.equal((await balance()).status, "unsettled");
await assert.rejects(event("s","settlement",1050,26,"NGN"), /currency/);
await assert.rejects(event("r","refund",100), /Full amount/);
await assert.rejects(event("w","dispute_won"), /transition/);
await db.exec("begin");
await event("bad","settlement",1049,26);
assert.equal((await balance()).status,"review");
assert.equal((await balance()).difference_cents,-1);
await db.exec("rollback");
assert.equal(await event("s","settlement",1050,26),true);
assert.equal(await event("s","settlement",1050,26),false);
await assert.rejects(event("s","settlement",1051,26), /Conflicting/);
assert.equal((await balance()).status,"held");
await db.exec("begin");
await event("r","refund");
assert.equal((await balance()).status,"reversed");
assert.equal((await balance()).platform_cents,0);
assert.equal((await balance()).instructor_cents,0);
await db.exec("rollback");
await db.exec(migration("20261217060000_test_usd_withdrawals"));
const { id:destination, instructor_id:owner } = (await db.query(`
  insert into learning_test_usd_destinations(instructor_id,country,currency)
  select instructor_id,'US','USD' from learning_test_usd_orders returning *`)).rows[0];
const id = crypto.randomUUID(), key = crypto.randomUUID();
const step = async (status, transfer=null, request=id, currency="USD", amount=861, instructor=owner) =>
  (await db.query("select step_learning_test_usd_withdrawal($1,$2,$3,$4,$5,$6,$7,$8) as ok",
    [request,ref,instructor,destination,currency,amount,status,transfer])).rows[0].ok;
await assert.rejects(step("reserved"),/Unavailable destination/);
await db.exec("update learning_test_usd_destinations set verified=true,route_enabled=true");
await assert.rejects(step("reserved"),/Ineligible earnings/);
await db.exec("update learning_test_usd_captures set held_until=now()-interval '1 minute'");
await assert.rejects(step("reserved",null,id,"NGN"),/Invalid test payout/);
await assert.rejects(step("reserved",null,id,"USD",862),/Ineligible earnings/);
await assert.rejects(step("reserved",null,id,"USD",861,crypto.randomUUID()),/Unavailable destination/);
assert.equal(await step("reserved"),true);
assert.equal(await step("reserved"),false);
await assert.rejects(step("reserved",null,crypto.randomUUID()),/unique constraint/);
await assert.rejects(step("paid",key),/transition/);
await db.exec("update learning_test_usd_destinations set route_enabled=false");
await assert.rejects(step("approved"),/Unavailable destination/);
await db.exec("update learning_test_usd_destinations set route_enabled=true");
await step("approved");
await db.exec("begin");
await event("blocked","dispute_open");
await assert.rejects(step("processing",key),/Ineligible earnings/);
await db.exec("rollback");
await db.exec("begin");
await step("cancelled");
await step("reserved",null,crypto.randomUUID());
await db.exec("rollback");
await step("processing",key);
await assert.rejects(step("paid",crypto.randomUUID()),/Conflicting/);
await db.exec("begin");
await step("failed",key);
await step("reserved",null,crypto.randomUUID());
await db.exec("rollback");
assert.equal(await step("paid",key),true);
assert.equal(await step("paid",key),false);
await assert.rejects(step("reserved",null,crypto.randomUUID()),/unique constraint/);
console.log("PASS sandbox withdrawal eligibility, approval, dispute, cancellation, failed retry and paid replay");
await db.exec("update learning_test_usd_captures set held_until=paid_at+interval '14 days'");
await event("d","dispute_open");
assert.equal((await balance()).status,"disputed");
await assert.rejects(event("r","refund"), /transition/);
await db.exec("begin");
await event("w","dispute_won");
assert.equal((await balance()).status,"held");
await db.exec("rollback");
await event("c","chargeback");
assert.deepEqual((await db.query("select recoverable_cents::int,requires_review from learning_test_usd_withdrawal_review")).rows,
  [{recoverable_cents:861,requires_review:true}]);
assert.equal((await balance()).status,"reversed");
await assert.rejects(event("r","refund"), /transition/);
console.log("PASS USD settlement fees, discrepancies, full refund, dispute and chargeback");
await db.close();
console.log("PASS USD preview commission override, rounding, refresh and price change");
