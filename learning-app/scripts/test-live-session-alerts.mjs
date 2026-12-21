// Test delivery with in-memory dependencies. No network or database access.
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

import { createRequire } from "node:module";
import * as urls from "../app/lib/site-urls.mjs";
const require=createRequire(import.meta.url);
function load(name){
  const mod={};
  const src=fs.readFileSync(new URL("../app/lib/email/"+name+".ts",import.meta.url),"utf8");
  vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
    exports:mod,URL,Buffer,AbortSignal,require:id=>id==="server-only"?{}:id.endsWith("site-urls.mjs")?urls:id.startsWith("./")?load(id.slice(2)):require(id)
  });
  return mod;
}
const calls = [], states = [];
let used = 73;
let event = {
  event:"test", title:"Live session scheduled", body:"Example course · 10:00 UTC",
  recipients:["one@example.invalid","two@example.invalid"],
};
const dependencies = {
  "server-only": {},
  "../supabase/admin": {createAdminClient:()=>({rpc:async(name,args)=>name==="claim_learning_session_email"?{data:event}:{data:states.push(args.p_state)}})},
  "../site-urls.mjs": urls,
  "./growvelt-email-template": load("growvelt-email-template"),
  "./email-center-provider-usage": load("email-center-provider-usage"),
};
const output = {};
const code = fs.readFileSync(new URL("../app/lib/email/live-session.ts",import.meta.url),"utf8");
vm.runInNewContext(ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  exports:output, require:name=>dependencies[name], AbortSignal,
  process:{env:{RESEND_API_KEY:"re_fake",RESEND_MARKETING_API_KEY:"re_fake"}},
  fetch:async(url,options)=>{
    if(url.endsWith("/usage"))return {ok:true,json:async()=>({object:"usage",emails:{daily:{used,limit:100},monthly:{used:64,limit:3000}},contacts:{used:592,limit:1000},segments:{used:3,limit:3}})};
    assert.equal(options.redirect, "manual", "Workers must not follow provider redirects");
    calls.push(options);
    if(url.endsWith("/emails"))return {ok:true,json:async()=>({id:"receipt"})};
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
  assert.match(message.html,/Open course questions/);
  assert.match(message.html,/Join your instructor live to ask questions and get feedback on your coursework/);
  assert.doesNotMatch(message.html,/meet\.google/);
}
assert.equal(calls[0].headers["Idempotency-Key"],"learning-session-test");
used++;
assert.equal(await send(),"quota");
used=0;
event.recipients.pop();
event.title="Live session cancelled";
assert.equal(await send(),"accepted");
assert.deepEqual(JSON.parse(calls[1].body).to,event.recipients);
assert.match(JSON.parse(calls[1].body).subject,/cancelled/);
assert.doesNotMatch(JSON.parse(calls[1].body).html,/Join your instructor live/);
assert.deepEqual(states,["accepted","quota","accepted"]);
event=null;
assert.equal(await send(),"no_batch");
assert.equal(calls.length,2);
console.log("PASS: separate messages, course link, idempotency, reserve and empty batch");
