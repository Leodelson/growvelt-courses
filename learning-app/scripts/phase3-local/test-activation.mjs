import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sql = name => readFileSync(new URL(name, import.meta.url),"utf8");
const db = new PGlite();
const seller = "'11111111-1111-4111-8111-111111111111'";
const reviewer = "'22222222-2222-4222-8222-222222222222'";
const plan = "'33333333-3333-4333-8333-333333333333'";
const deny = q => assert.rejects(db.exec(q),e=>e.code==="P7301");
try {
  // Minimal compatible RPC bodies to exercise the exact insertion points and rollback.
  await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table profiles(id uuid primary key);
  insert into profiles values (${seller}),(${reviewer});
  create table instructor_profiles(user_id uuid,approval_status text);
  insert into instructor_profiles values (${seller},'approved');
  create table account_capabilities(user_id uuid,capability text,status text);
  insert into account_capabilities values (${seller},'instructor','active');
  create table learning_instructor_payout_profiles(id bigint primary key,instructor_id uuid,currency text,provider text,provider_domain text,status text,disabled_at timestamptz,recipient_code text);
  insert into learning_instructor_payout_profiles values(1,${seller},'NGN','paystack','live','active',null,'RCP_test');
  create schema resource_pilot;
  create table resource_pilot.distribution(version_id uuid,channel text);
  insert into resource_pilot.distribution values(${plan},'live');
  create table resource_pilot.listings(owner_id uuid,version_id uuid,naira int,published_at timestamptz);
  create table learning_courses(id bigint,instructor_id uuid,status text,company_test_mode_only boolean,is_free boolean,price_amount numeric,price_currency text);
  insert into learning_courses values(1,${seller},'draft',false,false,500,'NGN'),(2,null,'published',false,false,500,'NGN');
  create table learning_subscription_plans(id uuid,instructor_id uuid,payment_domain text,currency text,status text,amount_minor bigint);
  insert into learning_subscription_plans values (${plan},${seller},'live','NGN','draft',10000);
  create table learning_live_subscription_plan_requests(id int);
  create function resolve_learning_commercial_terms_version(bigint,uuid) returns text language sql as $$ select 'ok'::text $$;
  create function initialize_paystack_live_learning_order(k bigint) returns void language plpgsql security definer as $$
  declare course_row record; terms_version text; begin
  select * into course_row from learning_courses where id=k;
  terms_version := public.resolve_learning_commercial_terms_version(course_row.id, course_row.instructor_id);
  end $$;
  create function begin_own_learning_live_subscription_plan(p_instructor_id uuid) returns void language plpgsql security definer as $$
  declare request_row record; begin select * into request_row from public.learning_live_subscription_plan_requests request; end $$;
  create function begin_own_learning_live_subscription_checkout(p_plan_id uuid) returns void language plpgsql security definer as $$
  declare attempt_row record; begin select * into attempt_row from learning_subscription_plans; end $$;
  create function resource_market(domain text) returns void language plpgsql security definer as $$
  declare rec record; begin select ${seller}::uuid owner_id into rec;
  if domain='live' and not exists(select from public.learning_instructor_payout_profiles) then raise insufficient_privilege; end if; end $$;
  `);
  await db.exec(sql('eligibility.sql'));
  await db.exec("update learning_courses set status='published' where id=1");
  await deny(sql('activate.sql'));
  await db.exec("rollback; update learning_courses set status='draft' where id=1");
  await db.exec(sql('activate.sql'));
  const paths=[
    "update learning_courses set status='published' where id=1",
    "select initialize_paystack_live_learning_order(1)",
    "insert into resource_pilot.listings values("+seller+","+plan+",500,now())",
    "select resource_market('live')",
    "update learning_subscription_plans set status='active'",
    "select begin_own_learning_live_subscription_plan("+seller+")",
    "select begin_own_learning_live_subscription_checkout("+plan+")"
  ];
  await deny('insert into resource_pilot.listings values('+seller+',gen_random_uuid(),500,now())');
  for(const q of paths) await deny(q);
  await db.exec(`insert into growvelt_eligibility.clearance values(${seller},1,'verified','NG','NG','NGN',now(),now()+interval '1 day','fixture',${reviewer})`);
  for(const q of paths) await db.exec(q);
  await deny('select initialize_paystack_live_learning_order(2)');
  for(const change of ["state='suspended'","residence='RU',bank_country='MD'","reviewed_at=now()-interval '2 days',expires_at=now()-interval '1 day'","payout_currency='USD'"]) {
    await db.exec("update growvelt_eligibility.clearance set "+change);
    for(const q of paths) await deny(q);
    await db.exec("update growvelt_eligibility.clearance set state='verified',residence='NG',bank_country='NG',payout_currency='NGN',expires_at=now()+interval '1 day'");
  }
  await db.exec("update learning_instructor_payout_profiles set status='disabled'");
  for(const q of paths) await deny(q);
  await db.exec(`insert into learning_courses values (3,${seller},'published',false,true,0,'NGN'),(4,${seller},'draft',false,false,500,'NGN');
    insert into resource_pilot.listings values(${seller},${plan},0,now());
    select resource_market('test');`);
  assert.equal((await db.query("select count(*)::int n from learning_courses")).rows[0].n,4);
  await db.exec("set role authenticated");
  await assert.rejects(db.exec("select * from growvelt_eligibility.clearance"),e=>e.code==='42501');
  console.log('PASS isolated publication and RPC guards, access restrictions and legacy courses');
} catch(e) {console.error(e.message,e.code,e.where);process.exitCode=1} finally {await db.close()}
