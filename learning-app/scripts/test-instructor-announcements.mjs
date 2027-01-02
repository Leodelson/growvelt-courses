import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
let admin = false, ids = ["a","b"];
const saved = new Set();
const db = {from(table) {
  if (table === "instructor_profiles") return {select:()=>({eq(field,status){
    assert.equal(field,"approval_status");
    assert.equal(status,"approved");
    return {limit:n=>({count:ids.length,data:ids.slice(0,n).map(user_id=>({user_id}))})};
  }})};
  assert.equal(table,"learning_notifications");
  return {upsert(rows,options){
    assert.deepEqual(options,{onConflict:"user_id,source_key",ignoreDuplicates:true});
    return {select:()=>({data:rows.filter(row=>{
      assert.equal(row.kind,"announcement");
      const key = row.user_id + ":" + row.source_key;
      if(saved.has(key)) return false;
      saved.add(key);
      return true;
    })})};
  }};
}};
const dependencies = {
  "@/app/lib/supabase/server":{createClient:()=>({auth:{getUser:()=>({data:{user:{id:"operator"}}})},rpc:()=>({data:admin})})},
  "@/app/lib/supabase/admin":{createAdminClient:()=>db},
  "@/app/lib/email/email-center-authorization":{isEmailOperator:()=>true},
  "../site-urls.mjs":await import("../app/lib/site-urls.mjs"),
};
function load(path){
  const exports={};
  const source=readFileSync(path+".ts","utf8");
  const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}});
  Function("require","exports",outputText)(name=>dependencies[name]??require(name),exports);
  return exports;
}
for(const key of ["security/request-origin","security/json-body","learning/instructor-announcements"]){
  dependencies["@/app/lib/"+key]=load("app/lib/"+key);
}
const {POST}=load("app/api/learning/admin/emails/announcements/route");
const send=(action,extra={},origin="https://www.growvelt.com")=>POST(new Request("https://www.growvelt.com/api/learning/admin/emails/announcements",{
  method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify({action,title:"Help",body:"Course tips",link:"courses",...extra})
}));
assert.equal((await send("test")).status,403);
admin=true;
assert.equal((await send("test",{},"https://example.org")).status,403);
assert.equal((await send("test",{link:"constructor"})).status,400);
assert.equal((await send("review",{body:" "})).status,400);
const {review,count}=await (await send("review")).json();
assert.equal(count,2);
assert.equal(saved.size,0);
assert.equal((await (await send("test")).json()).inserted,1);
assert.ok([...saved][0].startsWith("operator:instructor:test:"));
assert.equal((await send("publish",{review,title:"Edited"})).status,409);
ids=["a","c"];
assert.equal((await send("publish",{review})).status,409);
ids=["b","a"];
assert.equal((await (await send("publish",{review})).json()).inserted,2);
assert.equal((await (await send("publish",{review})).json()).inserted,0);
assert.equal(saved.size,3);
ids=[];
assert.equal((await send("review")).status,409);
ids=Array(1001).fill("a");
assert.equal((await send("review")).status,503);
console.log("Instructor announcement checks passed");
