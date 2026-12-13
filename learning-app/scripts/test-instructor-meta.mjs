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
