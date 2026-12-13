import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { PGlite } from "@electric-sql/pglite";

const read = path => readFileSync(path, "utf8");
const db = new PGlite();
await db.exec(`
  create role anon;
  create role authenticated;
  create role service_role;
  create schema auth;
  create function auth.uid() returns uuid language sql as $$select current_setting('test.actor',true)::uuid$$;
  create table profiles(id uuid primary key);
  create table instructor_profiles(user_id uuid unique, country text, phone text, headline text,
    expertise text[], years_experience smallint, teaching_experience text, bio text, motivation text,
    portfolio_url text, approval_status text default 'pending', created_at timestamptz default now());
`);
for (const name of ["20260924000000_add_instructor_application_submission_rpc","20261213100000_instructor_insert_receipt"]) {
  await db.exec(read("supabase/migrations/" + name + ".sql"));
}
const submit = (country = "Nigeria") => db.query(`select * from submit_own_instructor_application(
  $1,null,'Instructor',array['Excel'],1::smallint,'Education','Test bio','Test motivation',null)`, [country]);
await assert.rejects(submit(), {code:"42501"});
await db.exec("set test.actor='00000000-0000-4000-8000-000000000001'; insert into profiles values(auth.uid())");
await assert.rejects(submit(""), {code:"22023"});
const [{rows:[first]}, {rows:[retry]}] = await Promise.all([submit(), submit()]);
assert.ok(first.submission_receipt);
assert.equal(retry.submission_receipt, null);
assert.equal((await db.query("select * from instructor_profiles")).rows.length, 1);
await db.exec(`
  alter table instructor_profiles add reviewed_at timestamptz, add reviewed_by uuid, add review_note text, add updated_at timestamptz;
  create table learning_admin_submission_alerts(id uuid default gen_random_uuid(),kind text,source_id text,source_version text,actor_id uuid);
  create table learning_admin_submission_deliveries(alert_id uuid,recipient text);
`);
await db.exec(read("supabase/migrations/20261213110000_instructor_reapplication.sql"));
const reapply = () => db.query(`select * from reapply_own_instructor_application(
  '2026-12-12T12:00:00Z','Nigeria',null,'Updated headline',array['Excel'],1::smallint,'Teaching','Bio','Reason',null)`);
await assert.rejects(reapply(), {code:"PT409"});
await db.exec("update instructor_profiles set approval_status='approved',reviewed_at='2026-12-12T12:00:00Z'");
await assert.rejects(reapply(), {code:"PT409"});
await db.exec("update instructor_profiles set approval_status='rejected',review_note='Original decision',reviewed_at='2026-12-13T12:00:00Z'");
await assert.rejects(reapply(), {code:"PT409"});
await db.exec("update instructor_profiles set reviewed_at='2026-12-12T12:00:00Z'");
const updated=(await reapply()).rows[0];
assert.equal(updated.approval_status,"pending");
assert.equal(updated.submission_receipt,undefined);
await assert.rejects(reapply(), {code:"PT409"});
assert.equal((await db.query("select previous_note from instructor_reapplication_history")).rows[0].previous_note,"Original decision");
assert.equal((await db.query("select headline from instructor_profiles")).rows[0].headline,"Updated headline");
assert.equal((await db.query("select * from learning_admin_submission_alerts")).rows.length,1);
console.log("PASS reapplication, review history, stale form, duplicate, approved and pending protection");
await db.close();

// Run the shipped browser code with a recording transport. No live events.
const consent = stripTypeScriptTypes(read("app/lib/cookie-consent.ts"));
const source = read("app/components/instructor/measure-new-application.ts").replace(/^import .*;/, "");
const moduleText = consent + "\n" + stripTypeScriptTypes(source);
const {measureNewApplication: send,serializeCookieConsent} = await import("data:text/javascript," + encodeURIComponent(moduleText));
const calls=[];
globalThis.fetch = async (...args) => {calls.push(args); throw Error("blocked");};
globalThis.window={location:{origin:"https://www.growvelt.com"}};
globalThis.document={cookie:""};
const choice = advertising => "growvelt_cookie_consent=" + encodeURIComponent(JSON.stringify(serializeCookieConsent({analytics:false,advertising})));
for (const cookie of ["", "growvelt_cookie_consent=bad", choice(false)]) {
  document.cookie=cookie;
  send(first.submission_receipt);
}
document.cookie=choice(true);
window.location.origin="https://preview.example";
send(first.submission_receipt);
window.location.origin="https://www.growvelt.com";
for (const value of [retry.submission_receipt, undefined, "test@example.org", first]) send(value);
assert.equal(calls.length,0);
send(first.submission_receipt);
send(first.submission_receipt);
send(retry.submission_receipt);
assert.equal(calls.length,1);
const [[url, options]]=calls;
assert.equal(url.origin+url.pathname,"https://www.facebook.com/tr/");
assert.deepEqual(Object.fromEntries(url.searchParams), {id:"1041124084964142", ev:"SubmitApplication", eid:first.submission_receipt});
assert.equal(options.keepalive,true);
assert.equal(options.referrerPolicy,"origin");
assert.equal(options.body,undefined);
console.log("PASS: new insert only, repeat, validation, authentication, consent, host, blocked delivery and payload");
