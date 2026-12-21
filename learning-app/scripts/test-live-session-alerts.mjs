// Test delivery with in-memory dependencies. No network or database access.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const calls = [];
let used = 73;
let event = {
  event:"test", title:"Live session scheduled", body:"Example course · 10:00 UTC",
  recipients:["one@example.invalid","two@example.invalid"],
};
const dependencies = {
  "server-only": {},
  "../supabase/admin": {createAdminClient:()=>({rpc:async()=>({data:event})})},
  "../site-urls.mjs": {learningAbsoluteUrl:path=>"https://example.invalid"+path},
  "./growvelt-email-template": {renderGrowveltEmail:input=>JSON.stringify(input)},
  "./email-center-provider-usage": {
    readEmailCenterProviderUsage:async()=>({daily:{used,limit:100},monthly:{used:20,limit:3000}}),
    hasEmailCenterProviderHeadroom:()=>true,
  },
};
const output = {};
const code = fs.readFileSync(new URL("../app/lib/email/live-session.ts",import.meta.url),"utf8");
vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  exports:output, require:name=>dependencies[name], AbortSignal,
  process:{env:{RESEND_API_KEY:"fake",RESEND_MARKETING_API_KEY:"fake"}},
  fetch:async(url,options)=>{
    calls.push(options);
    return {ok:true,json:async()=>({data:[{},{}]})};
  },
});
const send=()=>output.deliverSessionNotice(35,"owner");
assert.equal(await send(),"accepted");
const batch=JSON.parse(calls[0].body);
assert.equal(batch.length,2);
for (const [index,message] of batch.entries()) {
  assert.deepEqual(message.to,[event.recipients[index]]);
  assert.ok(!JSON.stringify(message).includes(event.recipients[1-index]));
  assert.match(message.html,/course-qa\?course=35/);
  assert.doesNotMatch(message.html,/meet\.google/);
}
assert.equal(calls[0].headers["Idempotency-Key"],"learning-session-test");
used++;
assert.equal(await send(),"quota");
event=null;
assert.equal(await send(),"no_batch");
assert.equal(calls.length,1);
console.log("PASS: separate messages, course link, idempotency, reserve and empty batch");
