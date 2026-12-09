"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import styles from "./course-question-board.module.css";

type Locale = "en" | "fr" | "es";
type Reply = { id: string; author_id: string; author_name: string; body: string; created_at: string };
type Question = { id: string; learner_id: string; author_name: string; title: string; body: string; created_at: string; replies: Reply[] };
type BoardData = { course: { id: number; title: string; slug: string }; is_instructor: boolean; questions: Question[] };

const copy = {
  en: {
    eyebrow: "LEARN TOGETHER", title: "Course Q&A", intro: "Ask a question about the course and continue the conversation here when your instructor replies.",
    askTitle: "Ask a question", questionTitle: "Question title", questionBody: "Your question", titlePlaceholder: "What would you like help understanding?", bodyPlaceholder: "Add enough detail so your instructor can give a useful answer.",
    submit: "Post question", posting: "Posting…", loading: "Loading course questions…", empty: "No questions yet", emptyDetail: "Ask the first question to start the course conversation.",
    feed: "RECENT QUESTIONS", reply: "reply", replies: "replies", question: "question", questions: "questions", answer: "Write a reply", answerPlaceholder: "Share a clear answer with the learner.", sendAnswer: "Post reply", sending: "Sending…", awaiting: "Waiting for instructor reply", needsReply: "Needs your reply",
    posted: "Your question has been posted and the instructor was emailed.", postedEmailIssue: "Your question is posted. The instructor’s email alert could not be confirmed, but the question is saved here.", replied: "Reply posted. The learner will see it in Course Q&A and receive an in-app notification.",
    failed: "We couldn’t load Course Q&A. Please try again.", questionFailed: "We couldn’t post that question. Please try again.", replyFailed: "We couldn’t post that reply. Please try again.",
    backLearner: "Back to course", backInstructor: "Back to course editor", learner: "Learner", instructor: "Instructor", you: "You", chars: "characters", required: "COURSE DISCUSSION", retry: "Try again",
  },
  fr: {
    eyebrow: "APPRENDRE ENSEMBLE", title: "Questions et réponses", intro: "Posez une question sur le cours et poursuivez la conversation ici lorsque votre formateur répond.",
    askTitle: "Poser une question", questionTitle: "Titre de la question", questionBody: "Votre question", titlePlaceholder: "Que souhaitez-vous mieux comprendre ?", bodyPlaceholder: "Ajoutez assez de détails pour que votre formateur puisse répondre utilement.",
    submit: "Publier la question", posting: "Publication…", loading: "Chargement des questions…", empty: "Aucune question", emptyDetail: "Posez la première question pour démarrer la conversation.",
    feed: "QUESTIONS RÉCENTES", reply: "réponse", replies: "réponses", question: "question", questions: "questions", answer: "Écrire une réponse", answerPlaceholder: "Répondez clairement à l’apprenant.", sendAnswer: "Publier la réponse", sending: "Envoi…", awaiting: "En attente de la réponse du formateur", needsReply: "À répondre",
    posted: "Votre question est publiée et le formateur a reçu un e-mail.", postedEmailIssue: "Votre question est enregistrée. L’envoi de l’e-mail au formateur n’a pas pu être confirmé.", replied: "Réponse publiée. L’apprenant la verra ici et recevra une notification.",
    failed: "Impossible de charger les questions. Réessayez.", questionFailed: "Impossible de publier la question. Réessayez.", replyFailed: "Impossible de publier la réponse. Réessayez.",
    backLearner: "Retour au cours", backInstructor: "Retour à l’éditeur", learner: "Apprenant", instructor: "Formateur", you: "Vous", chars: "caractères", required: "DISCUSSION DU COURS", retry: "Réessayer",
  },
  es: {
    eyebrow: "APRENDER JUNTOS", title: "Preguntas del curso", intro: "Pregunta sobre el curso y continúa aquí la conversación cuando responda tu instructor.",
    askTitle: "Hacer una pregunta", questionTitle: "Título de la pregunta", questionBody: "Tu pregunta", titlePlaceholder: "¿Qué te gustaría entender mejor?", bodyPlaceholder: "Añade suficiente detalle para que tu instructor pueda responder bien.",
    submit: "Publicar pregunta", posting: "Publicando…", loading: "Cargando preguntas…", empty: "Aún no hay preguntas", emptyDetail: "Haz la primera pregunta para iniciar la conversación.",
    feed: "PREGUNTAS RECIENTES", reply: "respuesta", replies: "respuestas", question: "pregunta", questions: "preguntas", answer: "Escribir una respuesta", answerPlaceholder: "Explica la respuesta con claridad al estudiante.", sendAnswer: "Publicar respuesta", sending: "Enviando…", awaiting: "Esperando la respuesta del instructor", needsReply: "Necesita tu respuesta",
    posted: "Tu pregunta está publicada y se envió un correo al instructor.", postedEmailIssue: "Tu pregunta está guardada. No pudimos confirmar el correo al instructor.", replied: "Respuesta publicada. El estudiante la verá aquí y recibirá una notificación.",
    failed: "No se pudieron cargar las preguntas. Inténtalo de nuevo.", questionFailed: "No se pudo publicar la pregunta. Inténtalo de nuevo.", replyFailed: "No se pudo publicar la respuesta. Inténtalo de nuevo.",
    backLearner: "Volver al curso", backInstructor: "Volver al editor", learner: "Estudiante", instructor: "Instructor", you: "Tú", chars: "caracteres", required: "CONVERSACIÓN DEL CURSO", retry: "Reintentar",
  },
} as const;

export function CourseQuestionBoard({ courseId, courseTitle, locale, role }: { courseId: number; courseTitle: string; locale: Locale; role: "learner" | "instructor" }) {
  const text = copy[locale];
  const endpoint = `/api/learning/courses/${courseId}/questions`;
  const [data, setData] = useState<BoardData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusy, setReplyBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoadError(false);
    try {
      const response = await fetch(endpoint, { cache: "no-store", credentials: "same-origin" });
      if (!response.ok) throw new Error("Could not load questions");
      setData(await response.json() as BoardData);
    } catch {
      setLoadError(true);
    }
  }, [endpoint]);

  useEffect(() => { void refresh(); }, [refresh]);

  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }), [locale]);
  const isInstructor = role === "instructor";

  async function submitQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, body }) });
      const result = await response.json().catch(() => ({})) as { error?: string; email_sent?: boolean };
      if (!response.ok) throw new Error(result.error || text.questionFailed);
      setTitle("");
      setBody("");
      setNotice(result.email_sent ? text.posted : text.postedEmailIssue);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : text.questionFailed);
    } finally {
      setBusy(false);
    }
  }

  async function submitReply(event: FormEvent<HTMLFormElement>, questionId: string) {
    event.preventDefault();
    if (replyBusy) return;
    setReplyBusy(questionId);
    setNotice("");
    try {
      const response = await fetch(`${endpoint}/${questionId}/replies`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: replyDrafts[questionId] ?? "" }) });
      const result = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(result.error || text.replyFailed);
      setReplyDrafts((current) => ({ ...current, [questionId]: "" }));
      setNotice(text.replied);
      await refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : text.replyFailed);
    } finally {
      setReplyBusy(null);
    }
  }

  return (
    <div className={styles.board}>
      <header className={styles.header}>
        <div><p className="eyebrow">{text.eyebrow}</p><h1>{text.title}</h1><p>{text.intro}</p></div>
        <span className={styles.courseTag}>{courseTitle}</span>
      </header>

      {!isInstructor && <form className={styles.askCard} onSubmit={submitQuestion}>
        <div className={styles.sectionHeading}><div><p className="eyebrow">{text.required}</p><h2>{text.askTitle}</h2></div></div>
        <label>{text.questionTitle}<input required minLength={5} maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={text.titlePlaceholder} /></label>
        <label>{text.questionBody}<textarea required minLength={20} maxLength={5000} rows={5} value={body} onChange={(event) => setBody(event.target.value)} placeholder={text.bodyPlaceholder} /></label>
        <div className={styles.formFooter}><span>{body.length} / 5,000 {text.chars}</span><button className="button button-primary" disabled={busy}>{busy ? text.posting : text.submit}</button></div>
      </form>}

      {notice && <p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
      <section className={styles.questionSection} aria-label={text.title}>
        <div className={styles.sectionHeading}><div><p className="eyebrow">{text.feed}</p><h2>{data ? `${data.questions.length} ${data.questions.length === 1 ? text.question : text.questions}` : text.loading}</h2></div></div>
        {loadError ? <div className={styles.empty}><p>{text.failed}</p><button className="button button-secondary" onClick={() => void refresh()}>{text.retry}</button></div>
          : !data ? <p className={styles.loading} role="status">{text.loading}</p>
            : data.questions.length ? <div className={styles.questionList}>{data.questions.map((question) => <article className={styles.questionCard} id={question.id} key={question.id}>
              <div className={styles.questionMeta}><span>{question.author_name}</span><time dateTime={question.created_at}>{dateFormatter.format(new Date(question.created_at))}</time><span className={styles.replyCount}>{question.replies.length ? `${question.replies.length} ${question.replies.length === 1 ? text.reply : text.replies}` : isInstructor ? text.needsReply : text.awaiting}</span></div>
              <h3>{question.title}</h3><p className={styles.questionBody}>{question.body}</p>
              {question.replies.length > 0 && <div className={styles.replies}>{question.replies.map((reply) => <div className={styles.reply} key={reply.id}>
                <div className={styles.replyMeta}><strong>{reply.author_name || text.instructor}</strong><time dateTime={reply.created_at}>{dateFormatter.format(new Date(reply.created_at))}</time></div>
                <p>{reply.body}</p>
              </div>)}</div>}
              {isInstructor && <form className={styles.replyForm} onSubmit={(event) => void submitReply(event, question.id)}>
                <label>{text.answer}<textarea required minLength={2} maxLength={5000} rows={3} value={replyDrafts[question.id] ?? ""} onChange={(event) => setReplyDrafts((current) => ({ ...current, [question.id]: event.target.value }))} placeholder={text.answerPlaceholder} /></label>
                <button className="button button-secondary" disabled={replyBusy !== null}>{replyBusy === question.id ? text.sending : text.sendAnswer}</button>
              </form>}
            </article>)}</div>
            : <div className={styles.empty}><h3>{text.empty}</h3><p>{text.emptyDetail}</p></div>}
      </section>
    </div>
  );
}
