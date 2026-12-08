export async function syncLearningAppBadge(count: number) {
  if (typeof navigator === "undefined" || typeof navigator.setAppBadge !== "function") return;

  try {
    // Zero clears the badge, including when the learner logs out.
    await navigator.setAppBadge(count);
  } catch {
    // The operating system or the learner's notification settings can deny badging.
  }
}
