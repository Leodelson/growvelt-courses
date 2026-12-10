"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { FileText, LoaderCircle, Trash2, UploadCloud } from "lucide-react";
import { createClient } from "@/app/lib/supabase/browser";
import { useLanguage } from "@/app/components/language-provider";
import styles from "./course-resources.module.css";

const maximumBytes = 25 * 1024 * 1024;
type Resource = { id: string; file_name: string; file_size: number; created_at: string; download_url: string | null };
const copy = {
  en: { eyebrow: "COURSE MATERIALS", title: "Course materials", introInstructor: "Share PDFs learners can use alongside your lessons. Files are available only to enrolled learners.", introLearner: "Download course handouts and reference PDFs shared by your instructor.", upload: "Upload PDF", choose: "Choose a PDF or drag it here", limit: "PDF only · up to 25 MB per file", uploading: "Uploading PDF…", emptyInstructor: "No materials shared yet. Add a PDF handout or reference file for your learners.", emptyLearner: "Your instructor has not shared any PDFs for this course yet.", download: "Download PDF", remove: "Remove", removeLabel: "Remove", uploadFailed: "We couldn’t upload that PDF. Please try again.", invalid: "Choose a PDF file no larger than 25 MB.", listFailed: "Course materials are temporarily unavailable.", uploaded: "PDF added to this course.", removed: "PDF removed.", removing: "Removing…", file: "file", files: "files" },
  fr: { eyebrow: "DOCUMENTS DU COURS", title: "Documents du cours", introInstructor: "Partagez des PDF utiles aux apprenants. Seuls les apprenants inscrits peuvent y accéder.", introLearner: "Téléchargez les documents et PDF partagés par le formateur.", upload: "Ajouter un PDF", choose: "Choisissez un PDF ou déposez-le ici", limit: "PDF uniquement · 25 Mo maximum par fichier", uploading: "Envoi du PDF…", emptyInstructor: "Aucun document partagé. Ajoutez un support ou une référence PDF.", emptyLearner: "Le formateur n’a pas encore partagé de PDF pour ce cours.", download: "Télécharger le PDF", remove: "Supprimer", removeLabel: "Supprimer", uploadFailed: "Impossible d’ajouter ce PDF. Réessayez.", invalid: "Choisissez un PDF de 25 Mo maximum.", listFailed: "Les documents du cours sont temporairement indisponibles.", uploaded: "PDF ajouté au cours.", removed: "PDF supprimé.", removing: "Suppression…", file: "fichier", files: "fichiers" },
  es: { eyebrow: "MATERIALES DEL CURSO", title: "Materiales del curso", introInstructor: "Comparte PDF que ayuden a tus estudiantes. Solo los estudiantes inscritos podrán acceder.", introLearner: "Descarga apuntes y documentos PDF compartidos por tu instructor.", upload: "Subir PDF", choose: "Elige un PDF o suéltalo aquí", limit: "Solo PDF · máximo 25 MB por archivo", uploading: "Subiendo PDF…", emptyInstructor: "Aún no hay materiales. Añade un PDF o documento de referencia para tus estudiantes.", emptyLearner: "Tu instructor aún no ha compartido archivos PDF para este curso.", download: "Descargar PDF", remove: "Eliminar", removeLabel: "Eliminar", uploadFailed: "No se pudo subir el PDF. Inténtalo de nuevo.", invalid: "Elige un PDF de hasta 25 MB.", listFailed: "Los materiales no están disponibles temporalmente.", uploaded: "PDF añadido al curso.", removed: "PDF eliminado.", removing: "Eliminando…", file: "archivo", files: "archivos" },
} as const;

export function CourseResources({ courseId, mode }: { courseId: number; mode: "instructor" | "learner" }) {
  const { locale } = useLanguage();
  const text = copy[locale];
  const endpoint = `/api/learning/courses/${courseId}/resources`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [resources, setResources] = useState<Resource[]>([]);
  const [canManage, setCanManage] = useState(mode === "instructor");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store", credentials: "same-origin" });
      const result = await response.json().catch(() => ({})) as { resources?: Resource[]; can_manage?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || text.listFailed);
      setResources(result.resources ?? []);
      setCanManage(result.can_manage === true);
    } catch {
      setError(text.listFailed);
    } finally {
      setLoading(false);
    }
  }, [endpoint, text.listFailed]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function upload(file: File) {
    setNotice("");
    setError("");
    if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf") || file.size < 1 || file.size > maximumBytes) {
      setError(text.invalid);
      return;
    }
    setUploading(true);
    let path: string | null = null;
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error(text.uploadFailed);
      path = `${courseId}/${user.id}/${crypto.randomUUID()}.pdf`;
      const { error: uploadError } = await supabase.storage.from("learning-course-resources").upload(path, file, { cacheControl: "3600", contentType: "application/pdf", upsert: false });
      if (uploadError) throw new Error(text.uploadFailed);
      const response = await fetch(endpoint, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ file_name: file.name, storage_path: path }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || text.uploadFailed);
      setNotice(text.uploaded);
      await refresh();
    } catch (uploadError) {
      if (path) await createClient().storage.from("learning-course-resources").remove([path]).catch(() => undefined);
      setError(uploadError instanceof Error ? uploadError.message : text.uploadFailed);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void upload(file);
  }

  async function remove(resource: Resource) {
    if (removing) return;
    setRemoving(resource.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${endpoint}/${resource.id}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || text.uploadFailed);
      setResources((current) => current.filter((item) => item.id !== resource.id));
      setNotice(text.removed);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : text.uploadFailed);
    } finally {
      setRemoving(null);
    }
  }

  const bytes = (size: number) => size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;

  return <section className={styles.section} aria-labelledby={`course-resources-${courseId}`}>
    <header className={styles.heading}><div><p className="eyebrow">{text.eyebrow}</p><h2 id={`course-resources-${courseId}`}>{text.title}</h2><p>{mode === "instructor" ? text.introInstructor : text.introLearner}</p></div>{resources.length > 0 && <span className={styles.fileCount}>{resources.length} {resources.length === 1 ? text.file : text.files}</span>}</header>
    {canManage && <div className={`${styles.dropzone}${dragging ? ` ${styles.dragging}` : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }} onDrop={onDrop}>
      <span className={styles.uploadIcon}><UploadCloud aria-hidden="true" /></span><strong>{text.choose}</strong><small>{text.limit}</small>
      <button type="button" className="button button-secondary" disabled={uploading} onClick={() => inputRef.current?.click()}>{uploading ? <><LoaderCircle className={styles.spinner} aria-hidden="true" />{text.uploading}</> : <><UploadCloud aria-hidden="true" />{text.upload}</>}</button>
      <input ref={inputRef} className={styles.fileInput} type="file" accept="application/pdf,.pdf" aria-label={text.upload} disabled={uploading} onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
    </div>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}{error && <p className={styles.error} role="alert">{error}</p>}
    {loading ? <p className={styles.muted} role="status">{text.uploading}</p> : resources.length ? <ul className={styles.files}>{resources.map((resource) => <li className={styles.file} key={resource.id}>
      <span className={styles.fileIcon}><FileText aria-hidden="true" /></span><span className={styles.fileDetails}><strong title={resource.file_name}>{resource.file_name}</strong><small>{bytes(resource.file_size)}</small></span>
      <div className={styles.fileActions}>{resource.download_url && <a className="button button-secondary" href={resource.download_url} target="_blank" rel="noreferrer" download>{text.download}</a>}{canManage && <button className={styles.remove} type="button" aria-label={`${text.removeLabel}: ${resource.file_name}`} title={text.removeLabel} disabled={removing !== null} onClick={() => void remove(resource)}>{removing === resource.id ? <LoaderCircle className={styles.spinner} /> : <Trash2 aria-hidden="true" />}{removing === resource.id && <span>{text.removing}</span>}</button>}</div>
    </li>)}</ul> : <p className={styles.empty}>{mode === "instructor" ? text.emptyInstructor : text.emptyLearner}</p>}
  </section>;
}
