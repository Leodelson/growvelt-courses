// Run from learning-app. No provider traffic, real users or secrets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import * as urls from "../app/lib/site-urls.mjs";

const require = createRequire(import.meta.url);
const env = { NODE_ENV: "production", TURNSTILE_SECRET_KEY: "fixture-secret", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "fixture-site" };
const logs = [];
function load(path, dependencies = {}, globals = {}) {
  const exports = {};
  const js = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  vm.runInNewContext(js, { exports, URL, TextDecoder, FormData, AbortSignal, process: { env },
    console: { warn: (...args) => logs.push(args) }, require: id => dependencies[id] ?? require(id), ...globals });
  return exports;
}
const worker = urls.learningProductionWorkerOrigin;
const www = urls.futureLearningOrigin;
let calls = 0;
const valid = { success: true, hostname: new URL(www).hostname, action: "sign_up" };
let reply = valid;
const { POST } = load("app/api/auth/verify-turnstile/route.ts", {
  "@/app/lib/security/request-origin": load("app/lib/security/request-origin.ts", { "../site-urls.mjs": urls }),
  "@/app/lib/security/json-body": load("app/lib/security/json-body.ts"),
}, { fetch: async (url, options) => {
  calls++;
  assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.equal(options.body.get("response"), "fixture-token");
  if (reply === null) throw Error("offline");
  return Response.json(reply);
} });
function check(origin = www, host = worker, site = "same-origin", action = "sign_up") {
  return POST(new Request(host + "/api/auth/verify-turnstile", {
    method: "POST", headers: { ...(origin ? { origin } : {}), "content-type": "application/json", "sec-fetch-site": site },
    body: JSON.stringify({ token: "fixture-token", action }),
  }));
}
for (const origin of ["", "null", "https://jobs.growvelt.com", www + ".invalid"]) {
  assert.equal((await check(origin)).status, 403);
}
assert.equal((await check(www, worker, "cross-site")).status, 403);
assert.equal((await check(www, "https://other.invalid")).status, 403);
assert.equal((await check(www, worker, "same-origin", "other")).status, 400);
assert.equal(calls, 0);
for (const action of ["sign_up", "sign_in", "password_recovery"]) {
  for (const [origin, host] of [[www, worker], [www, www], ["https://growvelt.com", worker]]) {
    reply = { ...valid, action, hostname: new URL(origin).hostname };
    assert.equal((await check(origin, host, "same-origin", action)).status, 200);
  }
}
assert.equal(calls, 9);
for (reply of [{ success: false }, { ...valid, action: "sign_in" }, { ...valid, hostname: "wrong.invalid" }]) {
  assert.equal((await check()).status, 400);
}
reply = null;
assert.equal((await check()).status, 503);
let transport = () => check();
const client = load("app/lib/auth/turnstile.ts", {}, { fetch: (...args) => transport(...args) });
let signup, path;
const noop = () => null;
const formMocks = {
  react: { useRef: current => ({ current }), useState: value => [value === null ? "fixture-token" : value, noop] },
  "@/app/components/language-provider": { useLanguage: () => ({ t: key => key }) },
  "@/app/components/ui/action-button": { ActionButton: noop },
  "@/app/components/ui/inline-feedback": { InlineFeedback: noop },
  "@/app/components/auth/turnstile-widget": { TurnstileWidget: noop },
  "@/app/components/back-label": { BackLabel: noop },
  "@/app/lib/auth/redirect": load("app/lib/auth/redirect.ts", { "../site-urls.mjs": urls, "@/app/lib/site-urls.mjs": urls }),
  "@/app/lib/auth/turnstile": client,
  "@/app/lib/site-urls.mjs": urls,
  "@/app/lib/supabase/browser": { createClient: () => ({ auth: { signUp: async data => { signup = data; return {}; } } }) },
};
const formGlobals = { window: { location: { origin: www, assign: href => { path = href; } } }, FormData: class { get(key) {
  return key === "email" ? "fixture@example.invalid" : "fixture";
} } };
const { AuthForm } = load("app/components/auth/auth-form.tsx", formMocks, formGlobals);
const submit = () => AuthForm({ mode: "sign-up", next: "/teach/apply" }).props.onSubmit({ preventDefault: noop });
reply = { success: false, "error-codes": ["timeout-or-duplicate"] };
await submit();
assert.equal(signup, undefined);
reply = valid;
await submit();
assert.equal(new URL(signup.options.emailRedirectTo).searchParams.get("next"), "/teach/apply");
assert.equal(path, "/check-email?next=%2Fteach%2Fapply");
assert.equal(signup.options.captchaToken, undefined);
const beforeNative = calls;
env.LEARNING_AUTH_CAPTCHA_VERIFIER = "supabase";
assert.equal((await check()).status, 409);
assert.equal((await check("https://wrong.invalid")).status, 403);
transport = (_, options) => POST(new Request(worker + "/api/auth/verify-turnstile", {
  ...options, headers: { ...options.headers, origin: www },
}));
await submit();
assert.equal(signup.options.captchaToken, "fixture-token");
const attempts = [];
const denied = async options => {
  attempts.push(options.captchaToken);
  return { error: { code: "captcha_failed", status: 400 } };
};
const auth = {
  signUp: data => denied(data.options),
  signInWithPassword: data => denied(data.options),
  resetPasswordForEmail: (_, options) => denied(options),
};
const messages = [];
const mocks = { ...formMocks,
  react: { ...formMocks.react, useState: value => [value === null ? "fixture-token" : value, v => messages.push(v)] },
  "@/app/lib/supabase/browser": { createClient: () => ({ auth }) },
};
const deniedAuth = load("app/components/auth/auth-form.tsx", mocks, formGlobals);
const recovery = load("app/components/auth/password-forms.tsx", mocks, formGlobals);
path = undefined;
for (const form of [deniedAuth.AuthForm({ mode: "sign-up" }), deniedAuth.AuthForm({ mode: "sign-in" }), recovery.ForgotPasswordForm()]) {
  messages.length = 0;
  await form.props.onSubmit({ preventDefault: noop });
  assert.ok(messages.includes(client.challengeError({code:"captcha_failed"})));
  assert.ok(messages.includes(null));
  assert.equal(path, undefined);
}
assert.deepEqual(attempts, Array(3).fill("fixture-token"));
assert.equal(calls, beforeNative, "Supabase mode must never consume a challenge at Growvelt first");
delete env.LEARNING_AUTH_CAPTCHA_VERIFIER;
const { GET } = load("app/auth/callback/route.ts", {
  "@/app/lib/auth/redirect": load("app/lib/auth/redirect.ts", { "../site-urls.mjs": urls }),
  "@/app/lib/site-urls.mjs": urls,
  "@/app/lib/auth/login-activity": { recordLearningSignIn: async () => {} },
  "@/app/lib/supabase/logging": { logSupabaseError: noop },
  "@/app/lib/supabase/auth-callback": {
    preventAuthRedirectCaching: response => response,
    createAuthCallbackClient: () => ({ auth: { exchangeCodeForSession: async code => ({
      data: { session: code === "valid" ? { user: {} } : null },
    }) } }),
  },
});
const callback = new URL(signup.options.emailRedirectTo);
for (const [code, destination] of [["valid", "/teach/apply"], ["expired", "/auth/error"]]) {
  callback.searchParams.set("code", code);
  const response = await GET(new Request(callback));
  assert.equal(response.headers.get("location"), www + destination);
}
transport = () => new Response(null, { status: 429 });
assert.match((await client.verifyTurnstileToken("fixture-token", "sign_up")).message, /Too many/);
transport = () => { throw Error("offline"); };
assert.match((await client.verifyTurnstileToken("fixture-token", "sign_up")).message, /connect/);
env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "";
assert.equal((await client.verifyTurnstileToken("fixture-token", "sign_up")).ok, false);
assert.doesNotMatch(JSON.stringify(logs), /fixture/);
console.log("PASS: signup form, forwarded CAPTCHA, rejection, expiry, network errors and Teach callback intent");
