"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ExternalLink, Video } from "lucide-react";
import { createClient } from "@/app/lib/supabase/browser";
import styles from "./live-session.module.css";

const copy = {
  en: ["Live session","Schedule session","Edit","Cancel session","Join live session","Create a Google Meet link","Google Meet link","Start in your time zone","Duration","Save session","Close","The join link opens 10 minutes before the session.","Opens in Google Meet. The host may need to admit you.","Use a future start time and a standard Google Meet link.","Couldn’t update the session. Try again.","Remove this session from the course? This does not cancel the Google meeting.","Retry","Schedule one session at a time. Use a new link and admit only enrolled learners.","Couldn’t load the live session.","Optional group Q&A for enrolled learners."],
  fr: ["Session en direct","Planifier une session","Modifier","Annuler la session","Rejoindre la session","Créer un lien Google Meet","Lien Google Meet","Début dans votre fuseau horaire","Durée","Enregistrer","Fermer","Le lien sera disponible 10 minutes avant la session.","Ouverture dans Google Meet. L’hôte peut devoir vous accepter.","Choisissez une date future et un lien Google Meet standard.","Impossible de modifier la session. Réessayez.","Retirer la session du cours ? La réunion Google reste active.","Réessayer","Planifiez une session à la fois. Créez un nouveau lien et acceptez uniquement les participants inscrits.","Impossible de charger la session.","Questions en groupe facultatives pour les inscrits."],
  es: ["Sesión en vivo","Programar sesión","Editar","Cancelar sesión","Unirse a la sesión","Crear un enlace de Google Meet","Enlace de Google Meet","Inicio en tu zona horaria","Duración","Guardar sesión","Cerrar","El enlace se habilita 10 minutos antes de la sesión.","Se abre en Google Meet. Quizá el anfitrión deba admitirte.","Elige una fecha futura y un enlace estándar de Google Meet.","No se pudo actualizar la sesión. Inténtalo de nuevo.","¿Quitar la sesión del curso? La reunión de Google seguirá activa.","Reintentar","Programa una sesión a la vez. Crea un enlace nuevo y admite solo a estudiantes inscritos.","No se pudo cargar la sesión.","Sesión opcional de preguntas para estudiantes inscritos."],
};
type Session = { start: string; minutes: number; code: string | null };
const keepSession = { en: "Keep session", fr: "Garder la session", es: "Mantener sesión" };
const prefix = "https://meet.google.com/";

function localInput(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

export function LiveSession({courseId, courseTitle, locale, instructor = false}: {
  courseId: number; courseTitle: string; locale: keyof typeof copy; instructor?: boolean;
}) {
  const [session,setSession] = useState<Session | null>(null);
  const [failed,setFailed] = useState(false);
  const [ready,setReady] = useState(false);
  const [busy,setBusy] = useState(false);
  const [editing,setEditing] = useState(false);
  const [error,setError] = useState("");
  const sequence = useRef(0);
  const saving = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogId = useId();
  const t = copy[locale];
  const load = useCallback(async () => {
    if (saving.current) return;
    const request = ++sequence.current;
    try {
      const {data,error} = await createClient().rpc("learning_live_session",{p_course_id:courseId});
      if (request !== sequence.current) return;
      if (error) throw error;
      setSession(data);
      setFailed(false);
    } catch {
      if (request === sequence.current) setFailed(true);
    } finally {
      if (request === sequence.current) setReady(true);
    }
  },[courseId]);
  useEffect(() => {
    const initial = window.setTimeout(load,0);
    const resume = () => { if (!document.hidden) void load(); };
    document.addEventListener("visibilitychange",resume);
    return () => {

      clearTimeout(initial);
      document.removeEventListener("visibilitychange",resume);
    };
  },[load]);
  useEffect(() => {
    if (!session || failed) return;
    const start = Date.parse(session.start);
    const target = start + (session.code ? session.minutes : -10)*60000;
    const timer = window.setTimeout(load,Math.min(2147483647,Math.max(5000,target-Date.now()+500)));
    return () => clearTimeout(timer);
  },[session,failed,load]);

  async function update(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (saving.current) return;

    const form = event && new FormData(event.currentTarget);
    const code = String(form?.get("link")).trim().match(/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?(?:\?[^\s]*)?$/i)?.[1].toLowerCase();
    const start = new Date(String(form?.get("start")));
    if (form && (!code || !(start.getTime()>Date.now()) || localInput(start.toISOString())!==form.get("start"))) {
      setError(t[13]); return;
    }
    saving.current = true;
    sequence.current++;
    setBusy(true);
    setError("");
    try {
      const {data,error} = await createClient().rpc("learning_live_session",{
        p_course_id:courseId, p_action:form ? "save":"cancel",
        ...(form && {p_start:start.toISOString(),p_minutes:Number(form.get("minutes")),p_code:code}),
      });
      if (error) throw error;
      setSession(data);
      setEditing(false);
      setFailed(false);
    } catch { setError(t[14]); }
    finally { saving.current=false; setBusy(false); }
  }

  if (!ready || (!session && !instructor && !failed)) return null;
  const date = new Intl.DateTimeFormat(locale,{dateStyle:"full",timeStyle:"short"});
  const zone = date.resolvedOptions().timeZone;
  return <section aria-label={t[0]} className={styles.panel}>
    <div className={styles.title}><Video size={21} aria-hidden />{t[0]}</div>
    <strong className={styles.courseTitle}>{courseTitle}</strong>
    {failed && !editing ? <div role="status">{t[18]} <button type="button" onClick={load}>{t[16]}</button></div> :
      editing && instructor ? <form onSubmit={update}>
        <p>{t[17]}</p>
        <a href="https://meet.google.com/" target="_blank" rel="noopener noreferrer">{t[5]} ↗</a>
        <label>{t[6]}<input required type="url" name="link" maxLength={512} placeholder="https://meet.google.com/abc-defg-hij" defaultValue={session?.code ? prefix+session.code : ""}/></label>
        <div className={styles.fields}>
          <label>{t[7]} ({zone})<input required type="datetime-local" name="start" defaultValue={session ? localInput(session.start):""}/></label>
          <label>{t[8]}<select name="minutes" defaultValue={session?.minutes ?? 30}>{[15,30,45,60].map(n=><option key={n} value={n}>{n} min</option>)}</select></label>
        </div>
        <div className={styles.actions}><button className="button button-primary" disabled={busy}>{t[9]}</button>
          <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{setEditing(false);setError("")}}>{t[10]}</button></div>
      </form> : <>
        {session ? <>
          <time dateTime={session.start}>{date.format(new Date(session.start))} · {zone} · {session.minutes} min</time>
          <p>{session.code ? t[12]:t[11]}</p>
        </> : <p>{t[19]}</p>}
        <div className={styles.actions}>
          {session?.code && <a className="button button-primary" href={prefix+session.code} target="_blank" rel="noopener noreferrer">{t[4]} <ExternalLink aria-hidden size={16}/></a>}
          {instructor && <button className="button button-secondary" disabled={busy} type="button" onClick={()=>{setEditing(true);setError("")}}>{session?t[2]:t[1]}</button>}
          {instructor && session && <button type="button" className={styles.cancel} disabled={busy} onClick={()=>dialog.current?.showModal()}>{t[3]}</button>}
        </div>
      </>}
    {instructor && session && <dialog ref={dialog} className={styles.dialog}
      aria-labelledby={dialogId} aria-describedby={dialogId+"-details "+dialogId+"-help"}>
      <h2 id={dialogId}>{t[3]}</h2>
      <div id={dialogId+"-details"}>
        <strong>{courseTitle}</strong>
        <time dateTime={session.start}>{date.format(new Date(session.start))} · {zone}</time>
      </div>
      <p id={dialogId+"-help"}>{t[15]}</p>
      <div className={styles.dialogActions}>
        <button className="button button-secondary" type="button" onClick={()=>dialog.current?.close()}>{keepSession[locale]}</button>
        <button className={styles.confirmCancel} type="button" disabled={busy} onClick={()=>{
          dialog.current?.close();
          void update();
        }}>{t[3]}</button>
      </div>
    </dialog>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
