import "server-only";
import { createHash } from "node:crypto";

const bunnyVideoApi = "https://video.bunnycdn.com";
const videoIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function getLibrary() {
  const id = process.env.LEARNING_BUNNY_LIBRARY_ID?.trim();
  const key = process.env.LEARNING_BUNNY_STREAM_API_KEY?.trim();
  if (!id || !/^[1-9]\d*$/.test(id) || !key) {
    throw new Error("Lesson video uploads are unavailable.");
  }
  return { id, key };
}

export async function getBunnyUploadStatus(libraryId: string, videoId: string) {
  const library = getLibrary();
  if (library.id !== libraryId || !videoIdPattern.test(videoId)) {
    throw new Error("Invalid lesson video.");
  }
  const response = await fetch(`${bunnyVideoApi}/library/${library.id}/videos/${videoId}`, {
    headers: { AccessKey: library.key },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Unable to check the lesson video.");

  const { status, length, availableResolutions } = await response.json() as {
    status?: number;
    length?: number;
    availableResolutions?: string | null;
  };
  if (status === 5 || status === 8) return { status: "failed" } as const;
  const hasPlayableResolution = typeof availableResolutions === "string"
    && availableResolutions.split(",").some((resolution) => /^\d+p$/i.test(resolution.trim()));
  if ((status === 3 || hasPlayableResolution) && typeof length === "number"
    && Number.isSafeInteger(length) && length > 0 && length <= 86400) {
    return { status: "ready", durationSeconds: length } as const;
  }
  return { status: "processing" } as const;
}

/** Call only after checking course permissions and reserving upload capacity. */
export async function createBunnyUpload(title: string) {
  const library = getLibrary();
  const response = await fetch(`${bunnyVideoApi}/library/${library.id}/videos`, {
    method: "POST",
    headers: { AccessKey: library.key, "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Unable to create the lesson video.");

  const { guid } = await response.json() as { guid?: unknown };
  if (typeof guid !== "string" || !videoIdPattern.test(guid)) {
    throw new Error("The video provider returned an invalid identifier.");
  }

  const expires = String(Math.floor(Date.now() / 1000) + 2 * 60 * 60);
  const signature = createHash("sha256")
    .update(`${library.id}${library.key}${expires}${guid}`)
    .digest("hex");
  return {
    videoId: guid,
    endpoint: `${bunnyVideoApi}/tusupload`,
    headers: {
      LibraryId: library.id,
      VideoId: guid,
      AuthorizationExpire: expires,
      AuthorizationSignature: signature,
    },
  };
}
