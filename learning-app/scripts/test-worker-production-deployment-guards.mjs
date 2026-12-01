import assert from "node:assert/strict";
import {
  createFullTrafficDeploymentArgs,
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

process.stdout.write("Learning production deployment guards passed.\n");
