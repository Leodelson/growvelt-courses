// Only the local mode exists. Never fall through to another product's support API.
export function learningChatEnabled(env: Record<string, string | undefined> = process.env) {
  return env.LEARNING_HELP_CHAT_ENABLED === "true" &&
    (env.LEARNING_SHARED_SUPPORT_ENABLED ?? "false") === "false";
}
