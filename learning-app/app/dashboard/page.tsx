import { learningCourseHref } from "@/app/lib/learning/workspace";
import { listOwnLearningEnrollments } from "@/app/lib/learning/enrollments";
import { DashboardHome } from "@/app/components/learning/dashboard-home";
import {
  getActiveLearningEditorialCampaign,
  listPublicLearningSubjects,
  normalizePublicCatalogQuery,
  searchPublicPublishedLearningCourses,
} from "@/app/lib/catalog/published-courses";
import { getOwnSavedLearningCourseIds } from "@/app/lib/learning/saved-courses";
import { getRequestLocale } from "@/app/lib/i18n-server";

export const metadata = { title: "Learning home" };

export default async function DashboardPage() {
  const query = normalizePublicCatalogQuery({});
  const [campaign, savedCourseIds, locale, catalog, enrolled] = await Promise.all([
    getActiveLearningEditorialCampaign(),
    getOwnSavedLearningCourseIds(),
    getRequestLocale(),
    searchPublicPublishedLearningCourses(query),
    listOwnLearningEnrollments().catch(() => []),
  ]);
  const subjects = await listPublicLearningSubjects(catalog, locale);
  const current = enrolled.find(item => item.enrollmentStatus !== "completed" && item.progressPercent > 0 && item.progressPercent < 100 && item.slug);
  const course = current && {href:learningCourseHref(current),title:current.title,progressPercent:current.progressPercent};
  return <DashboardHome course={course} campaign={campaign} catalog={catalog} query={query} savedCourseIds={savedCourseIds} locale={locale} subjects={subjects} />;
}
