import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import ts from "typescript";
const id="12345678-1234-4234-8234-123456789012";
const user={id,email:"buyer@example.invalid",email_confirmed_at:"2026-01-01"};
let calls=[], external=0;
const config=()=>({mode:"live",liveLearnerCheckoutEnabled:true,checkoutEnabled:true,callbackUrl:"https://example.invalid"});
const payment=()=>{external++; throw Error("Unexpected provider call")};
const mocks={
  "server-only":{}, "next/server":{NextResponse:Response},
  "security/request-origin":{isLearningBrowserOrigin:()=>true},
  "security/json-body":{readBoundedJsonObject:r=>r.json()},
  "supabase/server":{createClient:async()=>({auth:{getUser:async()=>({data:{user}})}})},
  "supabase/admin":{createAdminClient:()=>({rpc:async name=>{calls.push(name);return {error:{code:"P7301"}}}})},
  "payments/paystack":{getPaystackConfig:config,getPaystackLiveConfig:config,initializePaystackLiveTransaction:payment},
  "payments/paystack-config":{isLiveLearnerCheckoutInScope:()=>true,paystackCallbackForRequest:()=>config().callbackUrl},
  "payments/paystack-subscriptions":{initializePaystackLiveSubscriptionCheckout:payment},
  "subscriptions/feature":{canStartLiveSubscriptionCheckout:()=>true},
  "resources/access":{resourceAccess:()=>true,resourceMarket:()=>({domain:"live",storefront:true,selling:true})}
};
for(const [path,fn,body,rpc] of [
  ["api/payments/paystack/initialize/route","POST",{courseId:1},"initialize_paystack_live_learning_order"],
  ["dashboard/resources/actions/route","POST",{action:"start",id},"resource_market"],
  ["lib/payments/learning-live-subscription-checkout","handleLearningLiveSubscriptionCheckout",{planId:id,requestId:id},"begin_own_learning_live_subscription_checkout"]
]){
  const source=readFileSync(new URL("../../app/"+path+".ts",import.meta.url),"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  vm.runInNewContext(code,{exports,Response,URL,process:{env:{NODE_ENV:"production"}},require:key=>mocks[key.replace("@/app/lib/","")]??{}});
  const res=await exports[fn](new Request("https://example.invalid",{method:"POST",headers:{origin:"https://example.invalid","content-type":"application/json"},body:JSON.stringify(body)}));
  assert.equal(res.status,409,path);
  assert.deepEqual(calls.splice(0),[rpc]);
  const data=await res.json();
  assert.ok(data.message&&!data.authorizationUrl);
  assert.equal(external,0);
}
console.log("PASS blocked course, resource and plan requests never open Paystack");

// Render the real moderation component with isolated hooks and a refused publication.
const form=readFileSync(new URL("../../app/components/admin/course-moderation-form.tsx",import.meta.url),"utf8");
const js=ts.transpileModule(form,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
for(const [locale,expected] of [["en",/payout eligibility/],["fr",/paiement du formateur/],["es",/cobro del instructor/]]){
  const state=[], exports={};
  let index=0, attempts=0;
  const jsx=(type,props)=>props;
  const modules={
    "react/jsx-runtime":{jsx,jsxs:jsx},
    react:{useState(initial){const i=index++;return [i in state?state[i]:initial,v=>state[i]=v]}},
    "next/navigation":{useRouter:()=>({refresh(){assert.fail("Blocked review refreshed as successful")}})},
    "@/app/components/language-provider":{useLanguage:()=>({locale})}
  };
  vm.runInNewContext(js,{exports,require:k=>modules[k]??{},fetch:async()=>{
    attempts++;return Response.json({code:"seller_unavailable"},{status:409});
  }});
  function render(){index=0;return exports.CourseModerationForm({courseId:1}).children}
  render().find(c=>c?.className==="admin-review-actions").children.at(-1).onClick();
  await render().find(c=>c?.onConfirm).onConfirm();
  assert.equal(attempts,1);
  assert.match(render().find(c=>c?.variant==="error").children,expected);
}
console.log("PASS blocked publication feedback in English, French and Spanish");
