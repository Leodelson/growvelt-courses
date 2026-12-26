import assert from "node:assert/strict";
import {
  createFullTrafficDeploymentArgs,
  isLearningChatBootstrap,
  findVersionTraffic,
  isSingleVersionAtFullTraffic,
} from "./worker-production-deployment-guards.mjs";

const activeVersionId = "06d16d75-0dc0-4bfa-9f60-b6fbe6b9dd00";
const candidateVersionId = "d4c569f8-07a4-4000-9000-000000000001";

assert.deepEqual(
  findVersionTraffic({ result: { versions: [{ version_id: activeVersionId, percentage: 100 }] } }),
  [{ versionId: activeVersionId, percentage: 100 }],
);
assert.equal(
  isSingleVersionAtFullTraffic({ versions: [{ version_id: candidateVersionId, percentage: 100 }] }, candidateVersionId),
  true,
);
assert.equal(
  isSingleVersionAtFullTraffic({ versions: [{ version_id: activeVersionId, percentage: 50 }, { version_id: candidateVersionId, percentage: 50 }] }, candidateVersionId),
  false,
);
assert.equal(
  isSingleVersionAtFullTraffic({ versions: [{ version_id: activeVersionId, percentage: 100 }] }, candidateVersionId),
  false,
);
assert.equal(isSingleVersionAtFullTraffic({ versions: [{ version_id: candidateVersionId, percentage: 99 }] }, candidateVersionId), false);
assert.equal(isSingleVersionAtFullTraffic({ versions: [{ version_id: candidateVersionId, percentage: "unknown" }] }, candidateVersionId), false);

const args = createFullTrafficDeploymentArgs("growvelt-learning-production", candidateVersionId);
assert.deepEqual(args.slice(0, 7), [
  "workers",
  "deployments",
  "create",
  "--worker",
  "growvelt-learning-production",
  "--strategy",
  "percentage",
]);
assert.equal(args[7], "--versions");
assert.deepEqual(JSON.parse(args[8]), [{ version_id: candidateVersionId, percentage: 100 }]);
assert.throws(() => createFullTrafficDeploymentArgs("../careers", candidateVersionId), TypeError);
assert.throws(() => createFullTrafficDeploymentArgs("growvelt-learning-production", "not-a-version-id"), TypeError);

const chat = "LEARNING_HELP_CHAT_ENABLED";
const shared = "LEARNING_SHARED_SUPPORT_ENABLED";
const diff = { activeVersionId: "631406af-test", added: [chat, shared] };
const candidate = new Map([[chat, {type: "plain_text", text: "true"}], [shared, {type: "plain_text", text: "false"}]]);
assert.equal(isLearningChatBootstrap(diff, candidate), true);
assert.equal(isLearningChatBootstrap({...diff, activeVersionId}, candidate), false);
assert.equal(isLearningChatBootstrap({...diff, added: [chat, shared, "OTHER"]}, candidate), false);
assert.equal(isLearningChatBootstrap(diff, new Map(candidate).set(shared, {type: "plain_text", text: "true"})), false);
assert.equal(isLearningChatBootstrap(diff, new Map(candidate).set(chat, {type: "secret_text", text: "true"})), false);
process.stdout.write("Learning production deployment guards passed.\n");
