import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const src = fs.readFileSync("app/components/learning/certificate-renderer.tsx", "utf8");
const { outputText } = ts.transpileModule(src, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022
} });
const mod = {};
const deps = {
  "@/app/lib/site-urls.mjs": { getLearningOrigin: () => "https://example.org", careersAbsoluteUrl: () => "/" },
  "@/app/components/ui/action-button": { ActionButton: "button" },
  "@/app/components/verified-provider-badge": { VerifiedProviderBadge: () => null }
};
new Function("exports", "require", outputText)(mod, key => deps[key] ?? require(key));
const record = { code: "TEST123", learnerName: "Sample learner", courseTitle: "Photography", instructorName: "Sample instructor", completedAt: "2026-01-01", issuedAt: "2026-01-02", status: "issued" };
const render = (extra, preview = false) => renderToStaticMarkup(React.createElement(mod.CertificateRenderer, { certificate: { ...record, ...extra }, preview }));
assert.match(render({design:null}), /Ndu Leonard/);
const standard = render({design:{}});
assert.match(standard, /Issued by Sample instructor/);
assert.doesNotMatch(standard, /Ndu Leonard/);
const design = { logo:"logo.png", signature:"sign.png", frame:"frame.png" };
const branded = render({design,providerName:"Studio"});
for(const item of ["Issued by Studio","Sample learner","Photography","TEST123","sign.png","frame.png","logo.png","Verify with Growvelt"]) assert.ok(branded.includes(item),item);
assert.doesNotMatch(render({design},true), /Download|Explore Jobs/);
const revoked = render({design,status:"revoked"});
assert.match(revoked,/Revoked certificate/);
assert.doesNotMatch(revoked,/Download/);
console.log("PASS legacy, standard, branded, preview and revoked certificates");

const custom = render({design:{artwork:"template.png",accent:"navy"}});
assert.match(custom,/data-accent="navy"/);
assert.match(custom,/template.png/);
assert.doesNotMatch(custom,/proudly presented/);
for (const value of ["Sample learner","Photography","TEST123","Verify with Growvelt"]) assert.ok(custom.includes(value));
console.log("PASS custom artwork retains personalized fields");
