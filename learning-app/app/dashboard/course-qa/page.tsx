import { CourseQuestionsInbox } from "@/app/components/learning/course-questions-inbox";
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";
import styles from "./page.module.css";

export const metadata = { title: "Course Questions" };

type CourseRow = { id: number; title: string; slug: string };
type QuestionRow = { course_id: number; title: string; created_at: string };

const copy = {
  en: { title: "Course Questions", intro: "Ask questions about courses you’re enrolled in and follow your own discussions here. Only you and the course instructor can see each question and its replies.", learner: "Your course discussions", emptyLearner: "No course discussions yet", emptyLearnerText: "Enroll in a course, then open its Course Questions to ask the instructor. Your questions and replies will appear here.", open: "Open Course Questions", ask: "Ask a question", explore: "Explore courses", count: "questions", noQuestions: "No questions yet. Start the conversation.", latest: "Your latest question", back: "My Courses", error: "Course discussions are temporarily unavailable." },
  fr: { title: "Questions et réponses", intro: "Posez des questions dans les cours auxquels vous êtes inscrit et retrouvez vos discussions ici. Seuls vous et le formateur du cours pouvez voir chaque question et ses réponses.", learner: "Vos discussions de cours", emptyLearner: "Aucune discussion pour le moment", emptyLearnerText: "Inscrivez-vous à un cours, puis ouvrez ses questions-réponses pour contacter le formateur. Vos questions et ses réponses apparaîtront ici.", open: "Ouvrir les questions", ask: "Démarrer une discussion", explore: "Explorer les cours", count: "questions", noQuestions: "Aucune question. Démarrez la conversation.", latest: "Votre dernière question", back: "Mes cours", error: "Les discussions sont temporairement indisponibles." },
  es: { title: "Preguntas del curso", intro: "Pregunta en cursos en los que estés inscrito y sigue aquí tus conversaciones. Solo tú y el instructor del curso pueden ver cada pregunta y sus respuestas.", learner: "Tus conversaciones de cursos", emptyLearner: "Aún no hay conversaciones", emptyLearnerText: "Inscríbete en un curso y abre sus preguntas para escribir al instructor. Tus preguntas y sus respuestas aparecerán aquí.", open: "Abrir preguntas", ask: "Iniciar conversación", explore: "Explorar cursos", count: "preguntas", noQuestions: "Aún no hay preguntas. Inicia la conversación.", latest: "Tu pregunta más reciente", back: "Mis cursos", error: "Las conversaciones no están disponibles temporalmente." },
} as const;

export default async function CourseQAPage() {
  const supabase = await createClient();
  const [{ data: auth }, locale] = await Promise.all([supabase.auth.getUser(), getRequestLocale()]);
  const user = auth.user;
  if (!user) redirect("/login?next=%2Fdashboard%2Fcourse-qa");
  const text = copy[locale];
  const admin = createAdminClient();

  const { data: enrollmentRows, error: enrollmentError } = await admin.from("enrollments")
    .select("course_id,status").eq("learner_id", user.id).in("status", ["active", "completed"])
    .order("enrolled_at", { ascending: false });
  const enrollmentIds = [...new Set((enrollmentRows ?? []).map((row: { course_id: number }) => Number(row.course_id)).filter(Number.isSafeInteger))];
  const { data: enrolledRows, error: enrolledError } = enrollmentIds.length
    ? await supabase.from("learning_courses").select("id,title,slug,instructor_id").in("id", enrollmentIds).eq("status", "published")
    : { data: [], error: null };
  const enrolledCourses: CourseRow[] = (enrolledRows ?? [])
    .filter(course => course.instructor_id !== user.id)
    .map(({ id, title, slug }) => ({ id: Number(id), title, slug }));
  const eligibleIds = enrolledCourses.map(course => course.id);
  const { data: questionRows, error: questionError } = eligibleIds.length
    ? await admin.from("learning_course_questions").select("course_id,title,created_at").in("course_id", eligibleIds)
      .eq("learner_id", user.id).order("created_at", { ascending: false }).limit(1000)
    : { data: [], error: null };
  const hasError = Boolean(enrollmentError || enrolledError || questionError);
  const byCourse = new Map<number, QuestionRow[]>();
  for (const question of (questionRows ?? []) as QuestionRow[]) byCourse.set(question.course_id, [...(byCourse.get(question.course_id) ?? []), question]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  function courseCard(course: CourseRow) {
    const questions = byCourse.get(course.id) ?? [];
    const latest = questions[0];
    return <article className={styles.card} key={course.id}>
      <div className={styles.cardMain}><MessagesSquare size={21} aria-hidden="true" /><h3>{course.title}</h3>{latest ? <p className={styles.latest}><span>{text.latest}:</span> {latest.title} · {date.format(new Date(latest.created_at))}</p> : <p className={styles.latest}>{text.noQuestions}</p>}</div>
      <div className={styles.cardAction}><span className={styles.count}>{questions.length} {questions.length === 1 ? (locale === "es" ? "pregunta" : "question") : text.count}</span><Link className="button button-secondary" href={`/dashboard/my-learning/${encodeURIComponent(course.slug)}/questions`}>{questions.length ? text.open : text.ask}</Link></div>
    </article>;
  }

  return <main className={`section-shell ${styles.page}`}>
    <header className={styles.hero}><div className={styles.heroCopy}><h1>{text.title}</h1><p>{text.intro}</p></div><Link className="button button-secondary" href="/dashboard/my-learning">{text.back}</Link></header>
    {hasError ? <p className={styles.error} role="status">{text.error}</p> :
    <section className={styles.section}>{enrolledCourses.length > 0 && <CourseQuestionsInbox courses={enrolledCourses} locale={locale} role="learner" />}<div className={styles.sectionHeading}><h2>{text.learner}</h2><span>{enrolledCourses.length}</span></div>{enrolledCourses.length ? <div className={styles.list}>{enrolledCourses.map(courseCard)}</div> : <div className={styles.empty}><h3>{text.emptyLearner}</h3><p>{text.emptyLearnerText}</p><Link className="button button-primary" href="/dashboard/explore">{text.explore}</Link></div>}</section>}
  </main>;
}
