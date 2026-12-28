export function findVersionTraffic(value) {
  if (!value || typeof value !== "object") return undefined;
  if (Array.isArray(value.versions)) {
    const versions = value.versions
      .map((entry) => ({
        versionId: entry?.version_id ?? entry?.versionId,
        percentage: Number(entry?.percentage),
      }))
      .filter((entry) => typeof entry.versionId === "string" && Number.isFinite(entry.percentage));
    if (versions.length > 0) return versions;
  }
  for (const entry of Array.isArray(value) ? value : Object.values(value)) {
    const found = findVersionTraffic(entry);
    if (found) return found;
  }
  return undefined;
}

export function isSingleVersionAtFullTraffic(value, expectedVersionId) {
  const versions = findVersionTraffic(value);
  return versions?.length === 1 &&
    versions[0].versionId === expectedVersionId &&
    versions[0].percentage === 100;
}

export function createFullTrafficDeploymentArgs(workerName, versionId) {
  if (typeof workerName !== "string" || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(workerName)) {
    throw new TypeError("A valid Cloudflare Worker name is required.");
  }
  if (typeof versionId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(versionId)) {
    throw new TypeError("A valid Cloudflare Worker version ID is required.");
  }
  return [
    "workers",
    "deployments",
    "create",
    "--worker",
    workerName,
    "--strategy",
    "percentage",
    "--versions",
    JSON.stringify([{ version_id: versionId, percentage: 100 }]),
  ];
}

// Permit only the initial resource configuration on the verified pre-launch version.
export function isResourceBootstrap(diff, candidate) {
  return diff.activeVersionId === "be1b14a8-1c78-45c4-a161-e651ec4953a8" &&
    diff.added.length === 3 &&
    [["RESOURCE_MARKET_MODE", "live"], ["RESOURCE_PUBLIC_CATALOG", "enabled"], ["RESOURCE_NGN_SALES", "enabled"]]
      .every(([name, value]) => diff.added.includes(name) &&
        candidate.get(name)?.type === "plain_text" && candidate.get(name).text === value);
}

// One-time migration from the pre-chat Learning deployment only.
export function isLearningChatBootstrap(diff, candidate) {
  return diff.activeVersionId.startsWith("631406af-") &&
    diff.added.length === 2 &&
    [["LEARNING_HELP_CHAT_ENABLED", "true"], ["LEARNING_SHARED_SUPPORT_ENABLED", "false"]]
      .every(([name, value]) => diff.added.includes(name) &&
        candidate.get(name)?.type === "plain_text" && candidate.get(name).text === value);
}
