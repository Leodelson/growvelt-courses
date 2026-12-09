"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { CloudUpload, X } from "lucide-react";
import type { Upload } from "tus-js-client";
import styles from "./lesson-video-upload.module.css";

const maxVideoBytes = 250 * 1024 * 1024;
const uploadEndpoint = "/api/instructor/video-uploads";

type UploadStatus = "idle" | "starting" | "uploading" | "interrupted" | "processing" | "ready" | "failed";

export function LessonVideoUpload({ courseId, title, pendingVideoId, pendingFileName, onUploaded, onReady }: {
  courseId: number;
  title: string;
  pendingVideoId: string;
  pendingFileName: string;
  onUploaded: (videoId: string, fileName: string) => void;
  onReady: (videoId: string, durationSeconds: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const uploader = useRef<Upload | null>(null);
  const active = useRef(false);
  const [uploadStatus, setStatus] = useState<UploadStatus>("idle");
  const status = uploadStatus === "idle" && pendingVideoId ? "processing" : uploadStatus;
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [currentVideoId, setVideoId] = useState("");
  const videoId = currentVideoId || pendingVideoId;
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [fileName, setFileName] = useState("");
  const [open, setOpen] = useState(false);
  const [checkFailed, setCheckFailed] = useState(false);
  const busy = status === "starting" || status === "uploading";
  const canSelect = status === "idle" || status === "ready" || status === "failed";

  useEffect(() => () => { void uploader.current?.abort(); }, []);

  async function start(file?: File) {
    if (active.current || !file) return;
    if (!/\.(mp4|mov|webm)$/i.test(file.name) || file.size === 0 || file.size > maxVideoBytes) {
      setMessage("Choose an MP4, MOV, or WebM video up to 250 MB.");
      return;
    }
    active.current = true;
    setFileName(file.name);
    setStatus("starting");
    setProgress(0);
    setMessage("");
    setPreviewUrl(null);
    setShowPreview(false);
    setCheckFailed(false);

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
          onUploaded(session.videoId, file.name);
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

  const markReady = useEffectEvent((id: string, duration: number, url: unknown) => {
    setStatus("ready");
    setMessage("Ready to preview. Save the lesson when you’re done.");
    setPreviewUrl(typeof url === "string" ? url : null);
    onReady(id, duration);
  });

  useEffect(() => {
    if (!open || status !== "processing" || !videoId || checkFailed) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ courseId: String(courseId), videoId });
    let timer: number;
    let delay = 4000;

    async function checkStatus() {
      try {
        const response = await fetch(`${uploadEndpoint}?${query}`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (result.status === "ready") {
          markReady(videoId, result.durationSeconds, result.previewUrl);
        } else if (result.status === "failed") {
          setStatus("failed");
          setMessage("Bunny couldn’t process that video. Choose another file.");
        } else {
          timer = window.setTimeout(checkStatus, delay);
          delay = Math.min(15000, delay * 2);
        }
      } catch {
        if (!controller.signal.aborted) setCheckFailed(true);
      }
    }

    void checkStatus();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, status, videoId, courseId, checkFailed]);

  return <div className={styles.control}>
    <button type="button" className="button button-secondary" aria-haspopup="dialog" onClick={() => {
      dialog.current?.showModal();
      setCheckFailed(false);
      setOpen(true);
    }}>
      <CloudUpload size={18} aria-hidden="true" />
      {status === "ready" ? "Manage video" : status === "idle" ? "Upload video" : "View upload"}
    </button>
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={headingId} onClose={() => {
      setOpen(false);
      setShowPreview(false);
    }}>
      <header className={styles.header}>
        <h2 id={headingId}>Upload lesson video</h2>
        <button type="button" className={styles.close} aria-label="Close video upload" onClick={() => dialog.current?.close()}>
          <X size={22} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.body}>
    <input ref={input} type="file" accept=".mp4,.mov,.webm" hidden onChange={(event) => {
      void start(event.currentTarget.files?.[0]);
      event.currentTarget.value = "";
    }} />
    {canSelect && status !== "ready" && <div className={styles.dropZone} onDragOver={(event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }} onDrop={(event) => {
      event.preventDefault();
      void start(event.dataTransfer.files[0]);
    }}>
      <span className={styles.icon}><CloudUpload size={34} aria-hidden="true" /></span>
      <strong>Drop your lesson video here</strong>
      <p>MP4, MOV, or WebM · Up to 250 MB</p>
      <button type="button" className="button button-primary" onClick={() => input.current?.click()}>
        Select video
      </button>
    </div>}
    {(fileName || pendingFileName) && status !== "failed" && <strong className={styles.filename}>{fileName || pendingFileName}</strong>}
    {busy && <div className={styles.progress}>
      <span>{status === "starting" ? "Starting upload…" : `Uploading · ${progress}%`}</span>
      <progress aria-label="Video upload progress" max={100} value={progress} />
    </div>}
    {status === "interrupted" && <button type="button" className="button button-secondary" onClick={() => {
      active.current = true;
      setMessage("");
      setStatus("uploading");
      uploader.current?.start();
    }}>Resume upload</button>}
    {status === "processing" && <div className={styles.progress} role="status">
      <strong>Processing your video</strong>
      <p className={styles.message}>{checkFailed
        ? "We couldn’t check the video’s status. Your upload is still saved."
        : "You can close this window and keep editing. We’ll check again when you reopen it."}</p>
      {checkFailed ? <button type="button" className="button button-secondary" onClick={() => setCheckFailed(false)}>
        Retry status check
      </button> : <progress aria-label="Video processing" />}
    </div>}
    {previewUrl && <button type="button" className="button button-secondary" aria-expanded={showPreview}
      onClick={() => setShowPreview((open) => !open)}>{showPreview ? "Close preview" : "Preview video"}</button>}
    {previewUrl && showPreview && <div className={styles.preview}>
      <iframe src={previewUrl} title="Lesson video preview" referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture" allowFullScreen />
    </div>}
    {message && <p className={styles.message} role="status">{message}</p>}
    {status === "ready" && <div className={styles.actions}>
      <button type="button" className="button button-secondary" onClick={() => input.current?.click()}>Replace video</button>
      <button type="button" className="button button-primary" onClick={() => dialog.current?.close()}>Done</button>
    </div>}
      </div>
      <footer className={styles.policies}>
        <p>By uploading a video, you agree to Growvelt’s <a href="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</a> and acknowledge our <a href="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.</p>
        <p>Only upload videos you own or have permission to use, and respect the privacy of anyone who appears in them.</p>
        <p>For course purchase refunds, see our <a href="/refund-policy" target="_blank" rel="noopener noreferrer">Refund Policy</a>. Policy links open in a new tab.</p>
      </footer>
    </dialog>
  </div>;
}
