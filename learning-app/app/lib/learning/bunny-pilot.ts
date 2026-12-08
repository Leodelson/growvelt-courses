import "server-only";
import { createHash } from "node:crypto";

export function getBunnyPilotEmbed(lessonId: number): string | null {
  if (process.env.LEARNING_BUNNY_PILOT_ENABLED !== "true"
    || process.env.LEARNING_BUNNY_PILOT_LESSON_ID !== String(lessonId)) return null;
  return getBunnyLessonEmbed(process.env.LEARNING_BUNNY_PILOT_VIDEO_ID);
}

export function getBunnyLessonEmbed(video: string | null | undefined): string | null {
  const library = process.env.LEARNING_BUNNY_LIBRARY_ID;
  const key = process.env.LEARNING_BUNNY_EMBED_TOKEN_KEY;
  if (!library || !/^[1-9]\d*$/.test(library) || !video ||
    !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(video) || !key?.trim()) return null;

  const expires = Math.floor(Date.now() / 1000) + 30 * 60;
  const token = createHash("sha256").update(`${key}${video}${expires}`).digest("hex");
  const url = new URL(`https://player.mediadelivery.net/embed/${library}/${video}`);
  url.search = new URLSearchParams({ token, expires: String(expires), autoplay: "false", preload: "false" }).toString();
  return url.href;
}
