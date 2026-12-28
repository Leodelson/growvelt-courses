import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const js=ts.transpileModule(readFileSync("app/lib/email/resource-review.ts","utf8"),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const api={}, sent=[];
let used=0;
const deps={
  "server-only":{},
  "../site-urls.mjs":{learningAbsoluteUrl:path=>"https://example.invalid"+path},
  "./admin-submission-worker":{adminAlertRecipients:{admin:"admin@example.invalid",owner:"owner@example.invalid"}},
  "./growvelt-email-template":{renderGrowveltEmail:JSON.stringify},
  "./email-center-provider-usage":{hasEmailCenterProviderHeadroom:()=>true,
    readEmailCenterProviderUsage:async()=>({daily:{used,limit:100},monthly:{used,limit:3000}})}
};
const env={RESEND_API_KEY:"mock",RESEND_MARKETING_API_KEY:"mock",LEARNING_ADMIN_ALERTS_ENABLED:"enabled"};
const mock=async(url,request)=>{
  sent.push({url,request,body:JSON.parse(request.body)});
  return Response.json(url.endsWith("/batch")?{data:[{id:"1"},{id:"2"}]}:{id:"3"});
};
new Function("exports","require","process","fetch",js)(api,name=>deps[name],{env},mock);
const item={version:"example",kind:"Ebook",title:"My workbook",naira:500,recipient:"author@example.invalid"};
for(const action of ["submit","approve","reject"])assert.equal(await api.notifyResourceReview(action,item),true);
assert.equal(sent[0].body.length,2);
assert.match(sent[0].body[0].html,/resources\/review/);
assert.deepEqual(sent[1].body.to,[item.recipient]);
assert.match(sent[1].body.html,/approved and published/);
assert.match(sent[2].body.html,/not approved/);
assert.equal(new Set(sent.map(x=>x.request.headers["Idempotency-Key"])).size,3);
used=74;
assert.equal(await api.notifyResourceReview("submit",item),false);
used=76;
assert.equal(await api.notifyResourceReview("approve",item),false);
assert.equal(sent.length,3);
console.log("Mock resource review email checks passed");
