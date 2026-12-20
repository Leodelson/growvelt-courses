import { publicPageMetadata } from "@/app/lib/seo";
import { PublicHome } from "@/app/components/public/public-home";
import { searchPublicPublishedLearningCourses, type PublishedCourse } from "@/app/lib/catalog/published-courses";
import { normalizePublicCatalogQuery } from "@/app/lib/catalog/public-catalog-query";

export const metadata = publicPageMetadata({
  title: "Online Courses and Professional Skills Training",
  description: "Explore online courses in business, technology, data and marketing. Learn at your own pace, ask instructors questions and earn verifiable certificates.",
  path: "/",
});

export default async function HomePage() {
  let courses: PublishedCourse[] = [];
  try {
    const catalog = await searchPublicPublishedLearningCourses(normalizePublicCatalogQuery({}));
    courses = catalog.courses;
  } catch {
    console.warn("Homepage course shelf unavailable");
  }
  return <PublicHome courses={courses} />;
}
