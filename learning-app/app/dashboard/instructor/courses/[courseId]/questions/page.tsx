import { LiveSession } from "@/app/components/learning/live-session";
import { CourseBack } from "@/app/components/learning/course-back";
import { notFound } from "next/navigation";
import { CourseQuestionBoard } from "@/app/components/learning/course-question-board";
import { getRequestLocale } from "@/app/lib/i18n-server";
import { getOwnInstructorCourse } from "@/app/lib/instructor/courses";

export const metadata = { title: "Student Questions" };

const backCopy = { en: "Back to course editor", fr: "Retour à l’éditeur", es: "Volver al editor" } as const;

export default async function InstructorCourseQuestionsPage({ params }: { params: Promise<{ courseId: string }> }) {
  const [{ courseId: rawCourseId }, locale] = await Promise.all([params, getRequestLocale()]);
  const courseId = Number(rawCourseId);
  if (!Number.isSafeInteger(courseId) || courseId < 1) notFound();
  const course = await getOwnInstructorCourse(courseId);
  if (!course) notFound();

  return <section className="section-shell" style={{ display: "grid", gap: 18, maxWidth: 1100, marginInline: "auto", paddingBlock: "0 40px" }}>
    <CourseBack href={`/dashboard/instructor/courses/${course.course_id}`}>{backCopy[locale]}</CourseBack>
    {course.status === "published" && <LiveSession courseId={course.course_id} courseTitle={course.title} instructor locale={locale} />}
    <CourseQuestionBoard courseId={course.course_id} courseTitle={course.title} locale={locale} role="instructor" />
  </section>;
}
