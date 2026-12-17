"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/app/lib/supabase/browser";
import type { CertificateDesign } from "@/app/lib/learning/certificates";
import { CertificateRenderer } from "../learning/certificate-renderer";

const fields = { frame: "Template background", logo: "Logo", signature: "Signature" };
type Field = keyof typeof fields;

async function prepare(file: File, field: Field) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 4194304)
    throw Error("Choose a PNG, JPEG or WebP up to 4 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const frame = field === "frame";
    canvas.width = frame ? 1500 : 480;
    canvas.height = frame ? 1062 : 180;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image preview unavailable.");
    const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    if (frame) ctx.clearRect(80, 60, 1340, 942);
    return canvas.toDataURL("image/png");
  } finally { image.close(); }
}

export function CertificateDesigner({ courseId, title }: { courseId: number; title: string }) {
  const [design, setDesign] = useState<CertificateDesign | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let active = true;

    createClient().rpc("course_certificate_design", { p_course_id: courseId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load your design. Refresh to try again.");
      else setDesign(data);
    });
    return () => { active = false; };
  }, [courseId]);

  async function change(key: Field, file?: File) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const next = { ...design };
      if (file) next[key] = await prepare(file, key);
      else delete next[key];
      if (JSON.stringify(next).length > 840000) throw Error("Choose simpler artwork. The combined design is too large.");
      setDesign(next);
      setChanged(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to prepare this file."); }
    finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const { error } = await createClient().rpc("course_certificate_design", { p_course_id: courseId, p_design: design });
      if (error) throw error;
      setChanged(false);
      setSaved(true);
    } catch { setError("Could not save this design. Please try again."); }
    finally { setBusy(false); }
  }

  return <details className="certificate-designer">
    <summary>Certificate design (optional)</summary>
    <p>Upload a landscape A4 border. Only the outer edge is used. Growvelt fills the centre with completion details. Leave all fields empty for the standard design.</p>
    <p>Use artwork you own. Your logo and signature will be visible to learners and anyone they share a download with. Changes only affect future certificates.</p>
    {design && <>
      <fieldset disabled={busy}>
        {(Object.keys(fields) as Field[]).map(key => <div key={key}>
          <label>{fields[key]}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void change(key, file);
          }} /></label>
          {design[key] && <button type="button" onClick={() => void change(key)}>Remove {fields[key].toLowerCase()}</button>}
        </div>)}
      </fieldset>
      <p>Preview · Sample details</p>
      <CertificateRenderer preview certificate={{ design, code: "PREVIEW", learnerName: "Learner name", instructorName: "Instructor name", courseTitle: title, completedAt: "2026-01-01", issuedAt: "2026-01-01", status: "issued" }} />
      <button type="button" className="button button-primary" disabled={!changed || busy} onClick={save}>Save certificate design</button>
      {changed && <p role="status">Save your changes before leaving this step.</p>}
      {saved && <p role="status">Certificate design saved.</p>}
    </>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
