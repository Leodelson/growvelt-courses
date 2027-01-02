"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { Locale } from "@/app/lib/i18n";
import styles from "./email-invitation.module.css";

const messages = {
  en: {
    title: "Want help creating your course?",
    help: "Ask us a question",
    body: "Get teaching tips, course news and occasional offers from Growvelt by email. This optional subscription applies to your whole Growvelt account. Your choice won’t affect instructor approval.",
    yes: "Subscribe to emails", no: "No thanks", busy: "Saving…",
    on: "You’re subscribed to Growvelt emails.", off: "Optional emails are off.",
    settings: "Change this anytime in Settings under Notifications.",
    error: "We couldn’t confirm your choice. Check Settings under Notifications. You can keep working."
  },
  fr: {
    title: "Besoin d’aide pour créer votre cours ?",
    help: "Posez-nous une question",
    body: "Recevez par e-mail des conseils pédagogiques, des actualités sur les cours et des offres occasionnelles de Growvelt. Cet abonnement facultatif concerne tout votre compte et n’influence pas l’approbation de votre candidature.",
    yes: "M’abonner aux e-mails", no: "Non merci", busy: "Enregistrement…",
    on: "Vous êtes abonné aux e-mails de Growvelt.", off: "Les e-mails facultatifs sont désactivés.",
    settings: "Modifiez ce choix dans Paramètres, rubrique Notifications.",
    error: "Choix non confirmé. Vérifiez vos paramètres de notification. Vous pouvez continuer."
  },
  es: {
    title: "¿Necesitas ayuda para crear tu curso?",
    help: "Haznos una pregunta",
    body: "Recibe consejos para enseñar, noticias sobre cursos y ofertas ocasionales de Growvelt por correo. Esta suscripción opcional se aplica a toda tu cuenta y no afecta a la aprobación de tu solicitud.",
    yes: "Suscribirme a los correos", no: "No, gracias", busy: "Guardando…",
    on: "Te has suscrito a los correos de Growvelt.", off: "Los correos opcionales están desactivados.",
    settings: "Puedes cambiar esta opción en Configuración, en Notificaciones.",
    error: "No se pudo confirmar tu elección. Revisa tus ajustes de notificaciones. Puedes continuar."
  },
};

export function EmailInvitation({ locale }: { locale: Locale }) {
  const copy = messages[locale];
  const [choice, setChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);

  async function save(marketingOptIn: boolean) {
    if (pending.current || choice !== null) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/learning/email/preferences", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ marketingOptIn }),
      });
      if (!response.ok || (await response.json()).marketingOptIn !== marketingOptIn) throw new Error();
      setChoice(marketingOptIn);
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <aside className={styles.card} aria-label={copy.title}>
    <strong>{copy.title}</strong>
    <Link href="/contact">{copy.help}</Link>
    <p role="status">{choice === null ? copy.body : choice ? copy.on : copy.off}</p>
    {choice === null && <div className={styles.actions}>
      <button className="button button-primary" type="button" disabled={busy} onClick={() => save(true)}>{busy ? copy.busy : copy.yes}</button>
      <button className="button button-secondary" type="button" disabled={busy} onClick={() => save(false)}>{copy.no}</button>
    </div>}
    {error && <p role="alert">{copy.error}</p>}
    <Link href="/dashboard/settings">{copy.settings}</Link>
  </aside>;
}
