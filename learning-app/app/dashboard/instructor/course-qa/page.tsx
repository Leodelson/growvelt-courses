import { CourseQuestionsInbox } from "@/app/components/learning/course-questions-inbox";
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";
import styles from "./page.module.css";

export const metadata = { title: "Student Questions" };

type CourseRow = { id: number; title: string };
type QuestionRow = { course_id: number; title: string; created_at: string };

const copy = {
  en: { title: "Student Questions", intro: "Questions from learners enrolled in your published courses. Only you can see and reply to questions for courses you own.", courses: "Your published courses", latest: "Latest learner question", noQuestions: "No learner questions yet", count: "questions", open: "Open Student Questions", empty: "No published courses yet", emptyCopy: "Once one of your courses is published and a learner asks a question, its discussion will appear here.", manage: "Manage courses", error: "We couldn’t load your instructor questions." },
  fr: { title: "Questions des apprenants", intro: "Questions des apprenants inscrits à vos cours publiés. Vous seul pouvez consulter et traiter les questions des cours qui vous appartiennent.", courses: "Vos cours publiés", latest: "Dernière question d’un apprenant", noQuestions: "Aucune question pour le moment", count: "questions", open: "Ouvrir les questions", empty: "Aucun cours publié", emptyCopy: "Lorsqu’un cours est publié et qu’un apprenant pose une question, la discussion apparaîtra ici.", manage: "Gérer les cours", error: "Impossible de charger les questions des apprenants." },
  es: { title: "Preguntas de estudiantes", intro: "Preguntas de estudiantes inscritos en tus cursos publicados. Solo tú puedes ver y responder las preguntas de los cursos que te pertenecen.", courses: "Tus cursos publicados", latest: "Pregunta más reciente", noQuestions: "Aún no hay preguntas", count: "preguntas", open: "Abrir preguntas", empty: "Aún no tienes cursos publicados", emptyCopy: "Cuando publiques un curso y un estudiante haga una pregunta, la conversación aparecerá aquí.", manage: "Administrar cursos", error: "No se pudieron cargar las preguntas de tus cursos." },
} as const;

export default async function InstructorCourseQAPage() {
  const supabase = await createClient();
  const [{ data: auth }, locale] = await Promise.all([supabase.auth.getUser(), getRequestLocale()]);
  const user = auth.user;
  if (!user) redirect("/login?next=%2Fdashboard%2Finstructor%2Fcourse-qa");

  const text = copy[locale];
  const admin = createAdminClient();
  const { data: courses, error: courseError } = await admin.from("learning_courses")
    .select("id,title").eq("instructor_id", user.id).eq("status", "published")
    .order("updated_at", { ascending: false });
  const courseIds = (courses ?? []).map((course) => course.id);
  const { data: questionRows, error: questionError } = courseIds.length
    ? await admin.from("learning_course_questions").select("course_id,title,created_at")
      .in("course_id", courseIds).order("created_at", { ascending: false }).limit(1000)
    : { data: [], error: null };
  const byCourse = new Map<number, QuestionRow[]>();
  for (const question of (questionRows ?? []) as QuestionRow[]) byCourse.set(question.course_id, [...(byCourse.get(question.course_id) ?? []), question]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const hasError = Boolean(courseError || questionError);

  return <main className={`section-shell ${styles.page}`}>
    <header className={styles.hero}><div><h1>{text.title}</h1><p>{text.intro}</p></div><Link className="button button-secondary" href="/dashboard/instructor/courses">{text.manage}</Link></header>
    {hasError ? <p className={styles.error} role="status">{text.error}</p> :
    <section className={styles.section} aria-labelledby="instructor-qa-courses">
      {!!courses?.length && <CourseQuestionsInbox courses={courses} locale={locale} role="instructor" />}
      <div className={styles.sectionHeading}><h2 id="instructor-qa-courses">{text.courses}</h2><span>{courses?.length ?? 0}</span></div>
      {courses?.length ? <div className={styles.list}>{courses.map((course: CourseRow) => {
        const questions = byCourse.get(course.id) ?? [];
        const latest = questions[0];
        return <article className={styles.card} key={course.id}>
          <div className={styles.cardMain}><MessagesSquare size={21} aria-hidden="true" /><h3>{course.title}</h3><p className={styles.latest}>{latest ? <><span>{text.latest}:</span> {latest.title} · {date.format(new Date(latest.created_at))}</> : text.noQuestions}</p></div>
          <div className={styles.cardAction}><span className={styles.count}>{questions.length} {questions.length === 1 ? (locale === "es" ? "pregunta" : "question") : text.count}</span><Link className="button button-secondary" href={`/dashboard/instructor/courses/${course.id}/questions`}>{text.open}</Link></div>
        </article>;
      })}</div> : <div className={styles.empty}><h3>{text.empty}</h3><p>{text.emptyCopy}</p><Link className="button button-primary" href="/dashboard/instructor/courses">{text.manage}</Link></div>}
    </section>}
  </main>;
}
