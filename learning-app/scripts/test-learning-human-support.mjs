// Exercise actual Learning routes with a fake session and in-memory inbox.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const id = "00000000-0000-4000-8000-000000000001";
const params = Promise.resolve({ id });
const env = {};
let user = { id: "customer" };
let alerts = 0;
const writes = [];
const cases = [{ id, user_id: "customer", status: "open" }];
const messages = Array.from({ length: 205 }, (_, index) => ({ id: index, sender_user_id: index % 2 ? "customer" : "agent", conversation_id: id }));
const db = {
  auth: { getUser: async () => ({ data: { user } }) },
  from(table) {
    let rows = [...(table === "learning_support_conversations" ? cases : messages)];
    return {
      in(column, ids) { assert.equal(table, "profiles"); return { data: [{ id: "customer", full_name: "Ada Lee" }, { id: "agent", full_name: "Sam Roy" }] }; },
      select() { return this; },
      eq(column, value) { rows = rows.filter(row => row[column] === value); return this; },
      maybeSingle() { return { data: rows[0] }; },
      order(column, { ascending }) {
        assert.equal(column, "created_at");
        if (!ascending) rows.reverse();
        return this;
      },
      limit(count) { return { data: rows.slice(0, count) }; },
    };
  },
  async rpc(name, args) { writes.push([name, args]); return { data: id }; },
};
const dependencies = {
  "next/server": { NextResponse: Response },
  "@/app/lib/supabase/server": { createClient: async () => db },
  "@/app/lib/security/request-origin": { isLearningBrowserOrigin: req => req.headers.get("origin") === "https://learning.test" },
  "@/app/lib/security/json-body": { readBoundedJsonObject: req => req.json(), JsonBodyError: Error },
  "@/app/lib/email/admin-submission-runtime": { scheduleAdminSubmissionAlerts: () => alerts++ },
};
function load(file) {
  const source = readFileSync(new URL("../app/" + file, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  vm.runInNewContext(outputText, { exports, URL, process: { env }, require: name => {
    assert.ok(Object.hasOwn(dependencies, name), name);
    return dependencies[name];
  } });
  return exports;
}
dependencies["@/app/lib/support/chat-config"] = load("lib/support/chat-config.ts");
const inbox = load("api/learning/support/route.ts");
const thread = load("api/learning/support/[id]/route.ts");
const base = "https://learning.test/api/learning/support";
const get = (query = "?view=chat") => thread.GET(new Request(base + "/" + id + query), { params });
const post = (route, payload, origin = "https://learning.test") => route.POST(new Request(base, {
  method: "POST", headers: { origin }, body: JSON.stringify(payload),
}), { params });

assert.equal((await get()).status, 404);
assert.equal((await (await get("")).json()).messages[0].id, 0);
env.LEARNING_HELP_CHAT_ENABLED = "true";
env.LEARNING_SHARED_SUPPORT_ENABLED = "true";
assert.equal((await get()).status, 404);
env.LEARNING_SHARED_SUPPORT_ENABLED = "false";
user = null;
assert.equal((await get()).status, 401);
assert.equal((await post(inbox, {})).status, 401);
assert.equal((await post(thread, {})).status, 401);
user = { id: "another-account" };
assert.equal((await get()).status, 404);
user = { id: "customer" };
const response = await get();
assert.equal(response.headers.get("cache-control"), "private, no-store");
const data = await response.json();
assert.equal(data.messages.length, 200);
assert.equal(data.messages[0].initials, "AL");
assert.equal(data.messages[1].initials, "SR");
assert.equal("sender_user_id" in data.messages[0], false);
assert.equal(JSON.stringify(data).includes("Sam Roy"), false);
assert.equal(data.messages[0].id, 5);
assert.equal(data.messages.at(-1).id, 204);
const request = { topic: "courses", subject: "My certificate", message: "I need help finding my certificate." };
assert.equal((await post(inbox, request, "https://another.test")).status, 403);
assert.equal((await post(thread, request, "https://another.test")).status, 403);
assert.equal((await post(inbox, { ...request, message: "short" })).status, 400);
assert.equal((await post(thread, { message: " " })).status, 400);
assert.equal(writes.length, 0);
assert.equal((await post(inbox, request)).status, 201);
assert.equal((await post(thread, { message: "Here is my course title" })).status, 204);
assert.deepEqual(writes.map(([name]) => name), ["create_learning_support_case", "post_learning_support_message"]);
assert.equal(writes[1][1].p_conversation_id, id);
assert.equal(alerts, 2);
console.log("PASS Learning support chat gate, owner filtering, latest messages, validation and inbox actions");
