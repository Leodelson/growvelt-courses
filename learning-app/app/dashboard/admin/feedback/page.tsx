import { redirect } from "next/navigation";
import Link from "@/app/components/learning-link";
import { isLearningAdmin } from "@/app/lib/admin/authorization";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { createClient } from "@/app/lib/supabase/server";
import { learningPath } from "@/app/lib/site-urls.mjs";
import styles from "./page.module.css";

export const metadata = { title: "Course Feedback & Reports" };
export const dynamic = "force-dynamic";

const states = { all: "All", open: "Needs reply", waiting: "Waiting on learner", resolved: "Resolved" };
type Score = { title: string; yes: number; no: number };
type Course = Score & { lessons: Map<number, Score> };

async function ratings() {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.from("learning_lesson_reactions")
      .select("course_id,lesson_id,reaction,lessons(title)")
      .order("updated_at", { ascending: false }).order("lesson_id").order("learner_id").limit(500);
    if (error || !data) return null;
    const groups = new Map<number, Course>();
    for (const row of data) {
      const lesson = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
      const course: Course = groups.get(row.course_id) ?? { title: "", yes: 0, no: 0, lessons: new Map() };
      const score = course.lessons.get(row.lesson_id) ?? { title: lesson?.title || "Untitled lesson", yes: 0, no: 0 };
      const key = row.reaction === 1 ? "yes" : "no";
      course[key]++;
      score[key]++;
      course.lessons.set(row.lesson_id, score);
      groups.set(row.course_id, course);
    }
    if (groups.size) {
      const { data: courses, error: lookupError } = await admin.from("learning_courses").select("id,title").in("id", [...groups.keys()]);
      if (lookupError) return null;
      for (const item of courses ?? []) {
        const group = groups.get(item.id);
        if (group) group.title = item.title;
      }
    }
    return groups;
  } catch { return null; }
}

function ScoreLine({ score }: { score: Score }) {
  return <span className={styles.score}>{score.yes} helpful · {score.no} not helpful</span>;
}

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  if (!await isLearningAdmin()) redirect(learningPath("/dashboard"));
  const params = await searchParams;
  const status = params.status === "open" || params.status === "waiting" || params.status === "resolved" ? params.status : "all";
  const page = Math.min(100000, Math.max(1, Math.floor(Number(params.page) || 1)));
  const db = await createClient();
  const query = db.from("learning_support_conversations").select("id,subject,status,last_message_at", { count: "exact" })
    .eq("topic", "courses").like("subject", "Lesson report: %");
  if (status !== "all") query.eq("status", status);
  const [{ data, count, error }, groups] = await Promise.all([
    query.order("last_message_at", { ascending: false }).order("id").range((page - 1) * 20, page * 20 - 1),
    ratings(),
  ]);
  const href = (filter: string, number = 1) => `/dashboard/admin/feedback?status=${filter}&page=${number}`;
  return <main className={styles.page}>
    <header><p className="eyebrow">Admin reviews</p><h1>Course Feedback &amp; Reports</h1>
      <p>Review issues learners flag in class and see which lessons they find helpful.</p></header>
    <section><h2>Lesson reports {error ? null : <small>{count}</small>}</h2>
      <p>Open a report to read the details, reply to the learner or mark it resolved in Support inbox.</p>
      <nav aria-label="Report status">{Object.entries(states).map(([key, label]) =>
        <Link key={key} href={href(key)} prefetch={false} aria-current={key === status ? "page" : undefined}>{label}</Link>)}</nav>
      {error ? <p role="alert">Reports couldn’t load. Try refreshing this page.</p> : !data?.length ? <p>No reports in this view.</p> :
        data.map(item => <Link key={item.id} className={styles.report} href={`/dashboard/support/${item.id}`} prefetch={false}>
          <span><strong>{item.subject.slice("Lesson report: ".length)}</strong><small>Updated {new Date(item.last_message_at).toLocaleString("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" })} UTC</small></span>
          <span>{states[item.status as keyof typeof states] ?? item.status}</span></Link>)}
      {!error && (page > 1 || (count ?? 0) > page * 20) && <nav aria-label="Report pages">
        {page > 1 && <Link href={href(status, page - 1)}>Previous</Link>}
        {(count ?? 0) > page * 20 && <Link href={href(status, page + 1)}>Next</Link>}</nav>}
    </section>
    <section><h2>Lesson helpfulness</h2><p>Based on the 500 most recent ratings across all courses. Select a course to see individual lessons.</p>
      {!groups ? <p role="alert">Ratings couldn’t load. Try refreshing this page.</p> : !groups.size ? <p>No lesson ratings yet.</p> :
        [...groups].map(([id, course]) => <details key={id}><summary>{course.title || "Untitled course"}<ScoreLine score={course} /></summary>
          {[...course.lessons].map(([lessonId, score]) => <div className={styles.lesson} key={lessonId}>{score.title}<ScoreLine score={score} /></div>)}
        </details>)}
    </section>
  </main>;
}
