import { DashboardDiscovery } from "./dashboard-discovery";
import Link from "next/link";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { CourseShelf } from "@/app/components/course-shelf";
import { PublicCatalog } from "@/app/components/public-catalog";
import type { ActiveLearningCampaign, PublicCatalogResult } from "@/app/lib/catalog/published-courses";
import { publicCatalogHref, type PublicCatalogQuery } from "@/app/lib/catalog/public-catalog-query";
import type { Locale } from "@/app/lib/i18n";
import { DashboardSpotlightArt } from "./dashboard-spotlight-art";
import { dashboardHomeCopy } from "./dashboard-home-copy";
import styles from "./dashboard-home.module.css";

const explorePath = "/dashboard/explore";

export function DashboardHome({ course, campaign, catalog, query, savedCourseIds, locale, subjects }: {
  campaign: ActiveLearningCampaign | null;
  catalog: PublicCatalogResult;
  query: PublicCatalogQuery;
  savedCourseIds: number[];
  locale: Locale;
  subjects: string[];
  course?: {href:string;title:string;progressPercent:number};
}) {
  const copy = dashboardHomeCopy[locale];
  const featured = campaign?.courses ?? [];
  const featureHref = featured[0] ? `/dashboard/courses/${encodeURIComponent(featured[0].slug)}` : explorePath;

  return (
    <div className={styles.page}>
      <header className={styles.spotlight}>
        <div className={styles.spotlightContent}>
          {campaign && <p className="eyebrow">{copy.featured}</p>}
          <h1>{campaign?.title ?? copy.title}</h1>
          <p>{campaign?.message ?? copy.intro}</p>
          <Link className="button button-primary" href={featureHref}>
            {featured[0] ? copy.viewCourse : copy.browseCatalog}
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
        <DashboardSpotlightArt locale={locale} />
      </header>

      <DashboardDiscovery locale={locale} course={course} />

      {featured.length > 0 && (
        <CourseShelf showCurrency title={copy.featured} courses={featured} dashboard authenticated savedCourseIds={savedCourseIds} />
      )}
      {subjects.length > 0 && (
        <section className={styles.subjects} aria-labelledby="home-subjects">
          <h2 id="home-subjects">{copy.browseSubjects}</h2>
          <ul>
            {subjects.map((subject) => (
              <li key={subject}>
                <Link href={publicCatalogHref(query, { category: subject }, explorePath)}>
                  <span className={styles.subjectIcon}><BookOpen size={18} aria-hidden="true" /></span>
                  <span className={styles.subjectName}>{subject}</span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PublicCatalog catalog={catalog} query={query} authenticated savedCourseIds={savedCourseIds} dashboard basePath={explorePath}
        homeFeed={{ title: copy.moreCourses, catalogLabel: copy.browseCatalog, excludedIds: featured.map(({ id }) => id) }} />
    </div>
  );
}
