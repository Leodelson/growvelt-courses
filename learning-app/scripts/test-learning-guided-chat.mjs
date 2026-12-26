import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

async function load(name) {
  const source = readFileSync(new URL(`../app/lib/support/${name}.ts`, import.meta.url), "utf8");
  return import("data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(source)));
}

const { availability } = await load("availability");
const openAt = utc => availability(new Date(utc)).open;
assert.equal(openAt("2026-12-21T07:59Z"), false);
assert.equal(openAt("2026-12-21T08:00Z"), true);
assert.equal(openAt("2026-12-21T15:59Z"), true);
assert.equal(openAt("2026-12-21T16:00Z"), false);
assert.equal(openAt("2026-12-25T12:00Z"), false);
assert.equal(openAt("2026-12-20T12:00Z"), false);
assert.match(availability(new Date("2026-12-24T16:00Z"), new Set(["2026-12-28"])).detail, /Tuesday.*29 Dec/);
assert.match(availability(new Date("2026-12-31T23:30Z")).detail, /Monday.*4 Jan/);

const { learningChatEnabled } = await load("chat-config");
const { guidedReply } = await load("guided-replies");
for (const chat of [undefined, "false", "true", "1", "TRUE"]) {
  for (const shared of [undefined, "false", "true", "invalid"]) {
    assert.equal(learningChatEnabled({
      LEARNING_HELP_CHAT_ENABLED: chat, LEARNING_SHARED_SUPPORT_ENABLED: shared,
    }), chat === "true" && (!shared || shared === "false"));
  }
}
const assistant = readFileSync(new URL("../app/components/learning-help-assistant.tsx", import.meta.url), "utf8");
const guides = [...assistant.matchAll(/id: "([a-z]+)", title:/g)].map(([, id]) => ({ id }));
for (const [text, expected] of [
  ["Hello, how do I find my certificate?", "certificates"],
  ["I paid for my course but need a refund", "payments"],
  ["How do I contact my instructor about course questions?", "questions"],
  ["Join a live session with my instructor", "live"],
  ["Missing instructor payout", "earnings"],
  ["Enrolled but can't find my course", "learning"],
  ["How can I apply to teach?", "teaching"],
  ["Team invitation", "organizations"],
  ["Sign-in problems", "account"],
  ["Explore courses", "courses"],
]) assert.equal(guidedReply(text, guides).guide?.id, expected, text);
for (const text of ["Speak to a human", "Talk to support", "unrecognized topic"]) {
  assert.equal(guidedReply(text, guides).support, true);
}
assert.match(guidedReply("Hello!", guides).body, /Hello/);
assert.match(guidedReply("This solved it", guides).body, /Glad/);
const chat = readFileSync(new URL("../app/components/learning-support-chat.tsx", import.meta.url), "utf8");
assert.doesNotMatch(chat, /fetch\(|localStorage|sessionStorage|\/api\/help-support|dangerouslySetInnerHTML/);
assert.match(chat, /LearningHumanSupport/);
console.log("PASS guided answers, Learning support fallback, isolation and disabled defaults");
