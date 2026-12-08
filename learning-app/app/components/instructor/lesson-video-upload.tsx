"use client";

import { useEffect, useRef, useState } from "react";
import type { Upload } from "tus-js-client";

const maxVideoBytes = 250 * 1024 * 1024;
const uploadEndpoint = "/api/instructor/video-uploads";

type UploadStatus = "idle" | "starting" | "uploading" | "interrupted" | "processing" | "ready" | "failed";

export function LessonVideoUpload({ courseId, title, onReady }: {
  courseId: number;
  title: string;
  onReady: (videoId: string, durationSeconds: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const uploader = useRef<Upload | null>(null);
  const active = useRef(false);
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [videoId, setVideoId] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const busy = status === "starting" || status === "uploading";

  useEffect(() => () => { void uploader.current?.abort(); }, []);

  async function start(file?: File) {
    if (active.current || !file) return;
    if (!/\.(mp4|mov|webm)$/i.test(file.name) || file.size === 0 || file.size > maxVideoBytes) {
      setMessage("Choose an MP4, MOV, or WebM video up to 250 MB.");
      return;
    }
    active.current = true;
    setStatus("starting");
    setProgress(0);
    setMessage("");
    setPreviewUrl(null);
    setShowPreview(false);

    try {
      const { Upload } = await import("tus-js-client");
      const response = await fetch(uploadEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ courseId, title: title.trim() || file.name.slice(0, 160) }),
      });
      const session = await response.json();
      if (!response.ok) throw new Error(session.error ?? "Unable to start the upload.");

      setVideoId(session.videoId);
      uploader.current = new Upload(file, {
        endpoint: session.endpoint,
        headers: session.headers,
        metadata: { title: title.trim() || file.name, filetype: file.type || "application/octet-stream" },
        retryDelays: [0, 1000, 3000, 5000],
        chunkSize: 8 * 1024 * 1024,
        storeFingerprintForResuming: false,
        onProgress(sent, total) { setProgress(total ? Math.floor(100 * sent / total) : 0); },
        onSuccess() {
          active.current = false;
          setStatus("processing");
        },
        onError() {
          active.current = false;
          setStatus("interrupted");
          setMessage("The upload was interrupted. Try resuming it.");
        },
      });
      setStatus("uploading");
      uploader.current.start();
    } catch (error) {
      active.current = false;
      setStatus("failed");
      setMessage(error instanceof Error ? error.message : "Unable to start the upload.");
    }
  }

  async function checkStatus() {
    if (active.current || !videoId) return;
    active.current = true;
    try {
      const query = new URLSearchParams({ courseId: String(courseId), videoId });
      const response = await fetch(`${uploadEndpoint}?${query}`, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.status === "ready") {
        setStatus("ready");
        setMessage("Your video is ready.");
        setPreviewUrl(typeof result.previewUrl === "string" ? result.previewUrl : null);
        onReady(videoId, result.durationSeconds);
      } else if (result.status === "failed") {
        setStatus("failed");
        setMessage("Bunny couldn’t process that video. Choose another file.");
      } else {
        setMessage("Your video is still processing. Check again in a moment.");
      }
    } catch {
      setMessage("We couldn’t check this video yet. Please try again.");
    } finally {
      active.current = false;
    }
  }

  return <div className="course-field" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
    event.preventDefault();
    if (status === "idle" || status === "failed" || status === "ready") void start(event.dataTransfer.files[0]);
  }}>
    <input ref={input} type="file" accept=".mp4,.mov,.webm" hidden onChange={(event) => {
      void start(event.currentTarget.files?.[0]);
      event.currentTarget.value = "";
    }} />
    {(status === "idle" || status === "ready" || status === "failed") && <>
      <button type="button" className="button button-secondary" onClick={() => input.current?.click()}>
        {status === "ready" ? "Replace video" : "Choose video"}
      </button>
      <span>Or drop an MP4, MOV, or WebM file here. Up to 250 MB.</span>
    </>}
    {busy && <progress aria-label="Video upload progress" max={100} value={progress} />}
    {status === "interrupted" && <button type="button" className="button button-secondary" onClick={() => {
      active.current = true;
      setMessage("");
      setStatus("uploading");
      uploader.current?.start();
    }}>Resume upload</button>}
    {status === "processing" && <button type="button" className="button button-secondary" onClick={() => void checkStatus()}>
      Check processing status
    </button>}
    {previewUrl && <button type="button" className="button button-secondary" aria-expanded={showPreview}
      onClick={() => setShowPreview((open) => !open)}>{showPreview ? "Close preview" : "Preview video"}</button>}
    {previewUrl && showPreview && <div className="lesson-video-frame">
      <iframe src={previewUrl} title="Lesson video preview" referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture" allowFullScreen />
    </div>}
    {message && <p role="status">{message}</p>}
  </div>;
}
