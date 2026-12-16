import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
const require=createRequire(import.meta.url),cache=new Map();
function load(file){if(cache.has(file))return cache.get(file);const mod={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:mod.exports,URL,require:id=>id==='server-only'?{}:['./email-rich','./email-markdown','./email-dark-compatibility','./growvelt-email-template','./email-center-legacy'].includes(id)?load('app/lib/email/'+id.slice(2)+'.ts'):id.endsWith('site-urls.mjs')?{learningAbsoluteUrl:path=>'https://www.growvelt.com'+path}:require(id)});cache.set(file,mod.exports);return mod.exports;}
const core=load('app/lib/email/email-center.ts'),authorization=load('app/lib/email/email-center-authorization.ts'),render=load('app/lib/email/email-center-render.ts').renderEmailCenterMessage;
const base={...core.emptyEmailDocument,subject:'Learning news',message:'Hello **learners**.\n\n- A new course\n- Your next lesson'};
for(const email of authorization.emailOperators)assert.equal(authorization.isEmailOperator({email,email_confirmed_at:'2026-10-22'}),true);
assert.equal(authorization.isEmailOperator({email:'other@growvelt.com',email_confirmed_at:'2026-10-22'}),false);
assert.equal(authorization.isEmailOperator({email:authorization.emailOperators[0]}),false);
assert.doesNotMatch(readFileSync(new URL('../app/lib/email/email-center.ts',import.meta.url),'utf8'),/nduleonardc|admin@growvelt/,'operator addresses are not part of the client-shared model');
assert.equal(core.parseEmailDocument(base).sender,'learning');
for(const document of [{...base,mode:'transactional'}, {...base,buttonText:'Click',buttonUrl:'javascript:alert(1)'},{...base,buttonText:'Click',buttonUrl:'https://www.growvelt.com.evil.invalid'},{...base,subject:'Header\r\nInjection'},{...base,audience:'specific',recipients:['unknown']},{...base,sender:'careers'}])assert.throws(()=>core.parseEmailDocument(document));
const html=render(core.parseEmailDocument({...base,buttonText:'Explore',buttonUrl:'https://www.growvelt.com/learn'}));
const withButton = {...base,buttonText:"Create your first course",buttonUrl:"https://www.growvelt.com/learn"};
const explicitSignOff = render(core.parseEmailDocument({...withButton,signOff:"Warm regards,\nGrowvelt Team"}));
const pastedSignOff = render(core.parseEmailDocument({...withButton,message:base.message+"\n\nWarm regards,  \nGrowvelt Team"}));
for (const email of [explicitSignOff,pastedSignOff]) {
  assert.match(email,/Create your first course[\s\S]*Warm regards,[\s\S]*Growvelt Team/);
  assert.equal(email.split("Warm regards,").length,2);
}
assert.match(html,/<strong>learners<\/strong>/);assert.match(html,/<ul /);assert.match(html,/growvelt-wordmark-purple-20261019/);assert.match(html,/RESEND_UNSUBSCRIBE_URL/);assert.match(html,/Review|Explore/);
const hostile=render({...base,message:'<script>alert(1)</script>\n\n<img src=x onerror=alert(2)>',mode:'transactional'});
assert.doesNotMatch(hostile,/<script|<img src=x|RESEND_UNSUBSCRIBE_URL/);assert.match(hostile,/&lt;script&gt;/);
const {deliverEmailCenterOperation}=load('app/lib/email/email-center-delivery.ts');
let claimed=false,calls=0;const states=[];
const store={claim:async()=>{if(claimed)return false;claimed=true;return true;},reserveBudget:async()=>true,checkpoint:async(state,id)=>states.push({state,id})};
const provider=async key=>{calls++;assert.equal(key,'learning-center-example');return{id:'provider-fixture'};};
await assert.rejects(deliverEmailCenterOperation(store,provider,'learning-center-example'),/activation/);assert.equal(calls,0);
const results=await Promise.all([deliverEmailCenterOperation(store,provider,'learning-center-example',true),deliverEmailCenterOperation(store,provider,'learning-center-example',true)]);
assert.equal(calls,1);assert.equal(results.filter(result=>result.state==='accepted').length,1);
claimed=false;await deliverEmailCenterOperation({...store,reserveBudget:async()=>false},provider,'learning-center-budget',true);assert.equal(calls,1);assert.equal(states.at(-1).state,'skipped');
claimed=false;await deliverEmailCenterOperation(store,async()=>{throw new Error('lost response');},'learning-center-timeout',true);assert.equal(states.at(-1).state,'uncertain');
claimed=false;await assert.rejects(deliverEmailCenterOperation({...store,checkpoint:async()=>{throw new Error('database unavailable');}},async()=>({id:'accepted-fixture'}),'learning-center-write',true),/database unavailable/);
assert.equal(claimed,true,'persistence failure retains claim instead of retrying provider');
console.log('PASS email-center validation, two confirmed operators, escaped branded formatting/preview, safe CTA, consent classification, disabled-by-default delivery, duplicate claims, budget denial, uncertain response and persistence failure. Provider/store fixtures only.');

const styled = {...withButton,message:"Welcome instructors!\n\nBest regards,\nTeam",rich:[
  {insert:"Welcome ",attributes:{bold:true,color:"#7733aa"}},
  {insert:"instructors!",attributes:{underline:true}},
  {insert:"\n\nBest regards,\nTeam\n"}
]};
const richHtml=render(core.parseEmailDocument(styled));
assert.match(richHtml,/<strong>.*Welcome .*<\/strong><u>instructors!<\/u>/);
assert.match(richHtml,/Create your first course[\s\S]*Best regards/);
assert.throws(()=>core.parseEmailDocument({...styled, message:"Different body"}));
for(const link of ["javascript:alert(1)","https://growvelt.com.invalid","data:text/html,test"]) {
  assert.throws(()=>core.parseEmailDocument({...styled,rich:[{insert:styled.message,attributes:{link}}]}));
}
const unsafe="<script>bad()</script>";
assert.doesNotMatch(render(core.parseEmailDocument({...base,message:unsafe,rich:[{insert:unsafe,attributes:{color:"red;display:none"}}]})),/<script>|red;display:none/);
console.log("PASS rich formatting, sign-off placement, unsafe links, injection and plain-text consistency");
