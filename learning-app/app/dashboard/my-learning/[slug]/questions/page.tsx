import { LiveSession } from "@/app/components/learning/live-session";
import { CourseBack } from "@/app/components/learning/course-back";
import { notFound } from "next/navigation";
import { CourseQuestionBoard } from "@/app/components/learning/course-question-board";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { getOwnEnrolledLearningCourse } from "@/app/lib/learning/enrollments";

export const metadata = { title: "Course Questions" };

const backCopy = { en: "Back to course", fr: "Retour au cours", es: "Volver al curso" } as const;

export default async function LearnerCourseQuestionsPage({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, locale] = await Promise.all([params, getRequestLocale()]);
  if (!slug || slug.length > 220) notFound();
  const course = await getOwnEnrolledLearningCourse(slug);
  if (!course) notFound();

  return <section className="section-shell" style={{ display: "grid", gap: 18, maxWidth: 1100, marginInline: "auto", paddingBlock: "0 40px" }}>
    <CourseBack href={`/dashboard/my-learning/${encodeURIComponent(course.slug)}`}>{backCopy[locale]}</CourseBack>
    <LiveSession courseId={course.id} courseTitle={course.title} locale={locale} />
    <CourseQuestionBoard courseId={course.id} courseTitle={course.title} locale={locale} role="learner" />
  </section>;
}
