"use client";

import { Upload, Check, Trash2, Award, ImagePlus } from "lucide-react";
import { useEffect, useState, useRef } from "react";
import { createClient } from "@/app/lib/supabase/browser";
import type { CertificateDesign } from "@/app/lib/learning/certificates";
import { CertificateRenderer } from "../learning/certificate-renderer";

const fields = { artwork: "Full design", frame: "Decorative frame", logo: "Logo", signature: "Signature" };
type Field = keyof typeof fields;

async function prepare(file: File, field: Field) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 4194304)
    throw Error("Choose a PNG, JPEG or WebP up to 4 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const frame = field === "frame" || field === "artwork";
    if (frame && image.width <= image.height) throw Error("Choose a landscape image for your certificate.");
    canvas.width = frame ? 1500 : 480;
    canvas.height = frame ? 1062 : 180;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Image preview unavailable.");
    const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
    const w = image.width * scale, h = image.height * scale;
    ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    if (field === "frame") ctx.clearRect(80, 60, 1340, 942);
    return canvas.toDataURL("image/png");
  } finally { image.close(); }
}

export function CertificateDesigner({ courseId, title }: { courseId: number; title: string }) {
  const [custom, setCustom] = useState(false);
  const inputs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});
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
      else { setDesign(data); setCustom(Boolean(data.artwork)); }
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
      if (JSON.stringify({ ...next, [custom ? "frame" : "artwork"]: undefined }).length > 840000) throw Error("Choose simpler artwork. The combined design is too large.");
      setDesign(next);
      setChanged(true);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to prepare this file."); }
    finally { setBusy(false); }
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      const { error } = await createClient().rpc("course_certificate_design", { p_course_id: courseId, p_design: activeDesign });
      if (error) throw error;
      setChanged(false);
      setSaved(true);
    } catch { setError("Could not save this design. Please try again."); }
    finally { setBusy(false); }
  }

  const activeDesign = { ...design };
  delete activeDesign[custom ? "frame" : "artwork"];
  const accent = design?.accent ?? "violet";
  const missing = custom && !design?.artwork;
  function modify() {
    setChanged(true);
    setSaved(false);
    setError("");
  }

  return <section className="certificate-designer" aria-labelledby="design-title">
    <div>
      <h2 id="design-title">Certificate design <small>Optional</small></h2>
      <p>After learners finish the course and meet its requirements, Growvelt adds their profile name, course title, dates and verification code automatically.</p>
    </div>
    {!design && !error && <p role="status">Loading design…</p>}
    {design && <>
      <fieldset disabled={busy} className="design-options">
        <legend>Choose a layout</legend>
        <div className="layout-options">
          <button type="button" aria-pressed={!custom} onClick={() => {
            setCustom(false); modify();
          }}>
            <span className="layout-option-icon"><Award size={24} aria-hidden="true" /></span>
            <span className="layout-option-copy">
              <strong>Standard template</strong>
              <small>Customize a ready-made certificate with your colors, logo and signature.</small>
            </span>
            <span className="layout-option-indicator" aria-hidden="true">{!custom && <Check size={15} />}</span>
          </button>
          <button type="button" aria-pressed={custom} onClick={() => {
            setCustom(true); modify();
          }}>
            <span className="layout-option-icon"><ImagePlus size={24} aria-hidden="true" /></span>
            <span className="layout-option-copy">
              <strong>Use my own design</strong>
              <small>Upload your own blank certificate artwork and preview the personalized result.</small>
            </span>
            <span className="layout-option-indicator" aria-hidden="true">{custom && <Check size={15} />}</span>
          </button>
        </div>
        <p>{custom ? "Upload a blank A4 landscape design. Keep the centre and bottom clear for personalized details and verification. Check the preview for overlaps." : "The standard certificate is ready to use. Skip these uploads to keep the built-in frame."}</p>
      </fieldset>
      <fieldset disabled={busy} className="design-options">
        <legend>Accent color</legend>
        <div className="design-colors">
          {["violet","navy","forest","wine","charcoal"].map(color =>
            <button type="button" key={color} data-accent={color} aria-pressed={accent === color}
              onClick={() => { setDesign({ ...design, accent: color }); modify(); }}>
              <span>{accent === color && <Check size={16} aria-hidden="true" />}</span>{color}
            </button>)}
        </div>
      </fieldset>
      <fieldset disabled={busy} className="design-options">
        <legend>Artwork</legend>
        <p>PNG, JPEG or WebP · Up to 4 MB per image. Use artwork you own. Anyone with a downloaded certificate can see the signature.</p>
        <div className="design-uploads">
          {([custom ? "artwork" : "frame", "logo", "signature"] as Field[]).map(key => <div key={key}>
            <strong>{fields[key]}</strong>
            {key === "frame" && <small>Optional. Upload a landscape image with a pattern around the edges. Only the outer edge will appear.</small>}
            {key === "logo" && <small>Optional. Upload your logo or your organization’s logo. It will appear at the top of the certificate.</small>}
            {key === "signature" && <small>Optional. Upload an image of your signature. It will appear above your name at the bottom of the certificate.</small>}
            <input hidden ref={el => { inputs.current[key] = el; }} type="file" accept="image/png,image/jpeg,image/webp" aria-label={fields[key]} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void change(key, file);
            }} />
            <button type="button" onClick={() => inputs.current[key]?.click()}><Upload size={18} aria-hidden="true" />{design[key] ? "Replace" : "Upload"} {key === "frame" ? "frame image" : fields[key].toLowerCase()}</button>
            {design[key] && <button type="button" aria-label={"Remove " + fields[key]} onClick={() => void change(key)}><Trash2 size={16} aria-hidden="true" />Remove</button>}
          </div>)}
        </div>
      </fieldset>
      {missing ? <p role="status">Upload your blank design to preview it.</p> : <div className="design-preview">
        <h3>Preview with sample details</h3>
        <CertificateRenderer preview certificate={{ design: activeDesign, code: "PREVIEW", learnerName: "Learner name", instructorName: "Instructor name", courseTitle: title, completedAt: "2026-01-01", issuedAt: "2026-01-01", status: "issued" }} />
      </div>}
      <div className="design-save">
        <p role="status">{busy ? "Processing…" : saved ? "Design saved." : changed ? "Save before leaving this step." : "Changes apply to future certificates only."}</p>
        <button type="button" className="button button-primary" disabled={!changed || busy || missing} onClick={save}>Save certificate design</button>
      </div>
    </>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
