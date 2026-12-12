function temporary(error: unknown) {
  if (!(error instanceof Error)) return false;
  const status = "status" in error ? error.status : undefined;
  return error.name === "AuthRetryableFetchError" ||
    status === 502 || status === 503 || status === 504 ||
    (error instanceof TypeError && /fetch failed|failed to fetch/i.test(error.message));
}

// Reuse the same client so a successful refresh also updates its cookies.
export async function checkSession<T extends { error: unknown }>(read: () => Promise<T>): Promise<T> {
  try {
    const result = await read();
    if (!temporary(result.error)) return result;
  } catch (error) {
    if (!temporary(error)) throw error;
  }
  await new Promise(resolve => setTimeout(resolve, 350));
  return read();
}
