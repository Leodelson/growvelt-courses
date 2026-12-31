// No network, app imports, production credentials or persistent database.
import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const source = read('../../supabase/migrations/20260907000000_add_instructor_payout_profile_recipient_foundation.sql');
const profiles = source.slice(source.indexOf('create table public.learning_instructor_payout_profiles'),source.indexOf('create table public.learning_instructor_payout_profile_events'));
const db = new PGlite();
const seller = '11111111-1111-4111-8111-111111111111';
try {
  await db.exec(`
    create schema pilot;
    create table public.profiles(id uuid primary key);
    insert into public.profiles values ('${seller}');
    ${profiles}
    insert into public.learning_instructor_payout_profiles
      (instructor_id,provider_domain,recipient_code,provider_recipient_id,bank_code,bank_name,account_name,account_last4,created_by)
      values ('${seller}','live','RCP_fixture','123','001','Fixture','Test','0000','${seller}');
    create table pilot.clearance(instructor_id uuid primary key,profile_id bigint,state text,
      residence text,bank_country text,payout_currency text,expires_at timestamptz);
    create table public.learning_courses(id bigint primary key,instructor_id uuid,is_free boolean,price_amount numeric,price_currency text);
    create table public.learning_subscription_plans(id bigint primary key,instructor_id uuid,amount_minor bigint,currency text);
    create table pilot.resources(id bigint primary key,owner_id uuid,naira bigint);
    insert into public.learning_courses values(1,'${seller}',false,500,'NGN'),(2,'${seller}',true,0,'NGN'),(3,'${seller}',true,500,'NGN');
    insert into public.learning_subscription_plans values(1,'${seller}',50000,'NGN');
    insert into pilot.resources values(1,'${seller}',500),(2,'${seller}',0);
    ${read('./seller-policy.sql')}
  `);
  let checks=0;
  async function check(kind,id,op,expected) {
    const {rows}=await db.query('select pilot.sale_gate($1,$2,$3) as decision',[kind,id,op]);
    assert.equal(rows[0].decision,expected,[kind,id,op,expected].join(' '));
    checks++;
  }
  async function paid(expected) {
    for(const kind of ['course','resource','subscription']) {
      for(const op of ['publish','checkout']) await check(kind,1,op,expected);
      for(const op of ['draft','existing_access']) await check(kind,1,op,'unchanged');
    }
  }
  await paid('review');
  for(const kind of ['course','resource']) for(const op of ['publish','checkout']) await check(kind,2,op,'unchanged');
  await check('course',3,'checkout','invalid');
  await check('resource',99,'checkout','invalid');
  await check('unknown',1,'checkout','invalid');
  await db.exec(`insert into pilot.clearance values ('${seller}',1,'verified','NG','NG','NGN',null)`);
  await paid('eligible');
  await db.exec(`
    create table pilot.earnings(id bigint primary key,instructor_id uuid,amount_minor bigint,currency text,available boolean);
    insert into pilot.earnings values
      (1,'${seller}',9999,'NGN',true),(2,'${seller}',10000,'NGN',true),
      (3,'${seller}',20000,'NGN',true),(4,'${seller}',20000,'USD',true),
      (5,'${seller}',20000,'NGN',false),(6,'${seller}',500000,'NGN',true),
      (7,'${seller}',500001,'NGN',true);
    ${read('./withdrawal.sql')}
  `);
  const scalar=async (sql,args)=>(await db.query('select '+sql+' as value',args)).rows[0].value;
  const request=(id,actor=seller)=>scalar('pilot.request_small($1,$2)',[id,actor]);
  for(const id of [1,4,5,7]) assert.equal(await request(id),null);
  assert.equal(await request(2,null),null);
  for(const [id,gross,net] of [[2,10000,9000],[3,20000,19000],[6,500000,499000]]) {
    const wid=await request(id);
    assert.ok(wid);
    const ref='fixture-'+id;
    const advance=(step,r,n=net)=>scalar('pilot.advance($1,$2,$3,$4,$5)',[wid,step,gross,n,r]);
    await assert.rejects(request(id),{code:'23505'});
    assert.equal(await advance('pending',ref),null);
    assert.equal(await advance('approved',null,gross),null);
    assert.equal(await advance('approved',null),wid);
    await db.exec("update pilot.clearance set state='suspended'");
    assert.equal(await advance('pending',ref),null);
    await db.exec("update pilot.clearance set state='verified'");
    assert.equal(await advance('pending',ref),wid);
    assert.equal(await advance('pending',ref),null);
    assert.equal(await advance('paid','wrong'),null);
    assert.equal(await advance('paid',ref,gross),null);
    assert.equal(await advance('paid',ref),wid);
    assert.equal(await advance('paid',ref),null);
  }
  console.log('Small NGN withdrawal simulation passed. No provider requests.');
  for(const [change,expected] of [
    ["state='suspended'",'review'],["expires_at=now()",'review'],["profile_id=2",'review'],
    ["residence='RU',bank_country='MD',payout_currency='USD'",'unsupported'],
    ["residence='RU',bank_country='KG',payout_currency='USD'",'unsupported'],
    ["payout_currency='USD'",'unsupported'],["residence=null",'unsupported']
  ]) {
    await db.exec('begin; update pilot.clearance set '+change);
    await paid(expected);
    await db.exec('rollback');
  }
  await db.exec("update public.learning_instructor_payout_profiles set provider_domain='test'");
  await paid('review');
  await db.exec("update public.learning_instructor_payout_profiles set provider_domain='live',status='disabled',disabled_at=now()");
  await paid('review');
  console.log(checks,'isolated eligibility decisions passed');
} finally { await db.close(); }
