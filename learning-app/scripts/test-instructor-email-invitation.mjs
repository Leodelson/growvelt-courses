import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createRequire} from "node:module";
import ts from "typescript";
const require = createRequire(import.meta.url);
let read, calls, state, cursor, fail;
const mocks = {
  "@/app/lib/supabase/server": {createClient: async () => ({
    from(table) {
      assert.equal(table, "learning_email_preferences");
      return {select: () => ({maybeSingle: async () => read})};
    }
  })},
  react: {
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => {state[index] = value;}];
    },
    useRef: () => ({current:false}),
  },
  "next/link": "a",
  "./email-invitation.module.css": {},
};
function load(path) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true
  }}).outputText, {exports, require: id => mocks[id] ?? require(id),
    fetch: async (url,options) => {
      assert.equal(url,"/api/learning/email/preferences");
      assert.equal(options.method,"POST");
      assert.equal(options.credentials,"same-origin");
      const body=JSON.parse(options.body);
      calls.push(body);
      return {ok:!fail,json:async()=>body};
    }});
  return exports;
}
const {shouldOfferInstructorEmails}=load("app/lib/instructor/email-invitation.ts");
for (const [data,error,expected] of [[null,null,true],[{marketing_opt_in:false},null,false],[{marketing_opt_in:true},null,false],[null,{},false]]) {
  read={data,error};
  assert.equal(await shouldOfferInstructorEmails(),expected);
}
const {EmailInvitation}=load("app/components/instructor/email-invitation.tsx");
for (const locale of ["en","fr","es"]) for (const optIn of [true,false]) {
  calls=[]; state=[]; fail=true;
  const render=()=>{cursor=0;return EmailInvitation({locale}).props.children;};
  const buttons=render()[3].props.children;
  assert.equal(calls.length,0);
  assert.ok(buttons.every(b=>b.props.type==="button"));
  const click=buttons[optIn?0:1].props.onClick;
  await Promise.all([click(),click()]);
  assert.deepEqual(calls,[{marketingOptIn:optIn}]);
  assert.equal(render()[4].props.role,"alert");
  fail=false;
  await render()[3].props.children[optIn?0:1].props.onClick();
  assert.equal(render()[3],false);
  assert.equal(render()[4],false);
  assert.equal(calls.length,2);
}
console.log("PASS: optional instructor email invitation, three languages, existing choices, failed reads, explicit choices, double click and retry.");
