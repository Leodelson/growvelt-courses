import Link from "next/link";
import { redirect } from "next/navigation";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";
import styles from "./page.module.css";

export const metadata = { title: "Course Q&A" };

type CourseRow = { id: number; title: string; slug: string; status?: string };
type QuestionRow = { id: string; course_id: number; title: string; created_at: string };

const copy = {
  en: { eyebrow: "LEARN TOGETHER", title: "Course Q&A", intro: "Ask instructors questions about enrolled courses, follow their replies, and manage every course conversation from one place.", learner: "Your course discussions", instructor: "Instructor question inbox", emptyLearner: "No course discussions yet", emptyLearnerText: "Enroll in a course, then open its Course Q&A to ask your instructor a question. Your questions and replies will appear here.", emptyInstructor: "No course questions yet", emptyInstructorText: "When a learner asks about one of your courses, the discussion will appear here. You can also open Course Q&A from any course in My Courses.", open: "Open Course Q&A", ask: "Start a discussion", explore: "Explore courses", count: "questions", noQuestions: "No questions yet. Start the conversation.", latest: "Latest question", back: "My Courses", error: "Course discussions are temporarily unavailable." },
  fr: { eyebrow: "APPRENDRE ENSEMBLE", title: "Questions et réponses", intro: "Posez vos questions sur les cours suivis, consultez les réponses et retrouvez toutes vos discussions ici.", learner: "Vos discussions de cours", instructor: "Boîte de réception des formateurs", emptyLearner: "Aucune discussion pour le moment", emptyLearnerText: "Inscrivez-vous à un cours, puis ouvrez ses questions-réponses pour contacter le formateur. Vos messages apparaîtront ici.", emptyInstructor: "Aucune question pour le moment", emptyInstructorText: "Les questions des apprenants apparaîtront ici. Vous pouvez aussi ouvrir les questions-réponses depuis chaque cours.", open: "Ouvrir les questions", ask: "Démarrer une discussion", explore: "Explorer les cours", count: "questions", noQuestions: "Aucune question. Démarrez la conversation.", latest: "Dernière question", back: "Mes cours", error: "Les discussions sont temporairement indisponibles." },
  es: { eyebrow: "APRENDER JUNTOS", title: "Preguntas del curso", intro: "Pregunta sobre tus cursos, sigue las respuestas del instructor y encuentra todas las conversaciones en un solo lugar.", learner: "Tus conversaciones de cursos", instructor: "Bandeja de preguntas del instructor", emptyLearner: "Aún no hay conversaciones", emptyLearnerText: "Inscríbete en un curso y abre sus preguntas para escribir al instructor. Tus preguntas y respuestas aparecerán aquí.", emptyInstructor: "Aún no hay preguntas", emptyInstructorText: "Las preguntas de los estudiantes aparecerán aquí. También puedes abrir las preguntas desde cada curso.", open: "Abrir preguntas", ask: "Iniciar conversación", explore: "Explorar cursos", count: "preguntas", noQuestions: "Aún no hay preguntas. Inicia la conversación.", latest: "Pregunta más reciente", back: "Mis cursos", error: "Las conversaciones no están disponibles temporalmente." },
} as const;

export default async function CourseQAPage() {
  const [{ data: auth }, locale] = await Promise.all([(await createClient()).auth.getUser(), getRequestLocale()]);
  const user = auth.user;
  if (!user) redirect("/login?next=%2Fdashboard%2Fcourse-qa");
  const text = copy[locale];
  const admin = createAdminClient();

  const [{ data: ownedRows, error: ownedError }, { data: enrollmentRows, error: enrollmentError }] = await Promise.all([
    admin.from("learning_courses").select("id,title,slug,status").eq("instructor_id", user.id).neq("status", "archived").order("updated_at", { ascending: false }),
    admin.from("enrollments").select("course_id,status").eq("learner_id", user.id).in("status", ["active", "completed"]).order("created_at", { ascending: false }),
  ]);

  const ownedCourses = (ownedRows ?? []) as CourseRow[];
  const enrollmentIds = [...new Set((enrollmentRows ?? []).map((row: { course_id: number }) => Number(row.course_id)).filter(Number.isSafeInteger))];
  const { data: enrolledRows, error: enrolledError } = enrollmentIds.length
    ? await admin.from("learning_courses").select("id,title,slug").in("id", enrollmentIds).neq("status", "archived")
    : { data: [], error: null };
  const enrolledCourses = (enrolledRows ?? []) as CourseRow[];
  const allIds = [...new Set([...ownedCourses, ...enrolledCourses].map((course) => course.id))];
  const { data: questionRows, error: questionError } = allIds.length
    ? await admin.from("learning_course_questions").select("id,course_id,title,created_at").in("course_id", allIds).order("created_at", { ascending: false }).limit(1000)
    : { data: [], error: null };
  const hasError = Boolean(ownedError || enrollmentError || enrolledError || questionError);
  const byCourse = new Map<number, QuestionRow[]>();
  for (const question of (questionRows ?? []) as QuestionRow[]) byCourse.set(question.course_id, [...(byCourse.get(question.course_id) ?? []), question]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  function courseCard(course: CourseRow, instructor: boolean) {
    const questions = byCourse.get(course.id) ?? [];
    const href = instructor ? `/dashboard/instructor/courses/${course.id}/questions` : `/dashboard/my-learning/${encodeURIComponent(course.slug)}/questions`;
    const latest = questions[0];
    return <article className={styles.card} key={`${instructor ? "instructor" : "learner"}-${course.id}`}>
      <div className={styles.cardMain}><p className="eyebrow">{instructor ? "INSTRUCTOR COURSE" : "ENROLLED COURSE"}</p><h3>{course.title}</h3>{latest ? <p className={styles.latest}><span>{text.latest}:</span> {latest.title} · {date.format(new Date(latest.created_at))}</p> : <p className={styles.latest}>{text.noQuestions}</p>}</div>
      <div className={styles.cardAction}><span className={styles.count}>{questions.length} {text.count}</span><Link className="button button-secondary" href={href}>{instructor ? text.open : questions.length ? text.open : text.ask} <span aria-hidden="true">→</span></Link></div>
    </article>;
  }

  return <main className={`section-shell ${styles.page}`}>
    <header className={styles.hero}><p className="eyebrow">{text.eyebrow}</p><h1>{text.title}</h1><p>{text.intro}</p></header>
    {hasError && <p className={styles.error} role="status">{text.error}</p>}
    {ownedCourses.length > 0 && <section className={styles.section}><div className={styles.sectionHeading}><h2>{text.instructor}</h2><span>{ownedCourses.length}</span></div>{ownedCourses.length ? <div className={styles.list}>{ownedCourses.map((course) => courseCard(course, true))}</div> : <div className={styles.empty}><h3>{text.emptyInstructor}</h3><p>{text.emptyInstructorText}</p></div>}</section>}
    <section className={styles.section}><div className={styles.sectionHeading}><h2>{text.learner}</h2><span>{enrolledCourses.length}</span></div>{enrolledCourses.length ? <div className={styles.list}>{enrolledCourses.map((course) => courseCard(course, false))}</div> : <div className={styles.empty}><h3>{text.emptyLearner}</h3><p>{text.emptyLearnerText}</p><Link className="button button-primary" href="/dashboard/explore">{text.explore} <span aria-hidden="true">→</span></Link></div>}</section>
    <Link className={styles.back} href="/dashboard/my-learning">← {text.back}</Link>
  </main>;
}
