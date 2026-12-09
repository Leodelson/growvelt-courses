import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseQuestionBoard } from "@/app/components/learning/course-question-board";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { getOwnEnrolledLearningCourse } from "@/app/lib/learning/enrollments";

export const metadata = { title: "Course Q&A" };

const backCopy = { en: "Back to course", fr: "Retour au cours", es: "Volver al curso" } as const;

export default async function LearnerCourseQuestionsPage({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()]);
  if (!slug || slug.length > 220) notFound();
  const course = await getOwnEnrolledLearningCourse(slug);
  if (!course) notFound();

  return <section className="section-shell" style={{ display: "grid", gap: 18, paddingBlock: "clamp(36px, 7vw, 80px)" }}>
    <Link className="back-link" href={`/dashboard/my-learning/${encodeURIComponent(course.slug)}`}>{backCopy[locale]}</Link>
    <CourseQuestionBoard courseId={course.id} courseTitle={course.title} locale={locale} role="learner" />
  </section>;
}
