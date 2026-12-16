"use client";

import { DashboardSpotlightArt } from "./learning/dashboard-spotlight-art";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PublishedCourseCard } from "@/app/components/published-course-card";
import { FeaturedLearningCampaign } from "@/app/components/featured-learning-campaign";
import { createClient } from "@/app/lib/supabase/browser";
import type { ActiveLearningCampaign, PublicCatalogResult, PublishedCourse } from "@/app/lib/catalog/published-courses";
import { PublicCatalogQuery, publicCatalogHref } from "@/app/lib/catalog/public-catalog-query";
import { useLanguage } from "@/app/components/language-provider";
import { EmptyState } from "@/app/components/ui/empty-state";
import { publicExperienceCopy } from "@/app/lib/public-experience-copy";
import styles from "./public-catalog.module.css";
import { CourseShelf } from "./course-shelf";
import { withCourseRatings } from "@/app/lib/catalog/course-ratings";
import { coursePresentationCopy } from "@/app/lib/catalog/course-presentation-copy";
import { LearningPathExplorer } from "./learning-path-explorer";

const categories = ["Business", "Business Intelligence", "Creative Skills", "Cybersecurity", "Data Analytics", "Data Science", "Digital Marketing", "Digital Skills", "Productivity", "Programming", "Web Development"];
const levels = ["Beginner", "Intermediate", "Beginner to intermediate", "Beginner to job-ready"];

type PublicCatalogCourseRow = {
  course_id: number;
  slug: string;
  title: string;
  summary: string | null;
  category: string | null;
  level: string | null;
  is_free: boolean;
  price_amount: number | null;
  price_currency: string | null;
  instructor_name: string | null;
  provider_name: string | null;
  provider_slug: string | null;
  provider_verified: boolean;
  total_courses: number;
};

function toCourse(row: PublicCatalogCourseRow): PublishedCourse {
  return { id: row.course_id, slug: row.slug, title: row.title, summary: row.summary, category: row.category, level: row.level, isFree: row.is_free, priceAmount: row.price_amount, priceCurrency: row.price_currency, instructorName: row.instructor_name, providerName: row.provider_name, providerSlug: row.provider_slug, providerVerified: row.provider_verified };
}

export function PublicCatalog({ catalog, query, authenticated, savedCourseIds = [], basePath = "/learn", dashboard = false, campaign = null, homeFeed }: {
  catalog: PublicCatalogResult;
  query: PublicCatalogQuery;
  authenticated: boolean;
  savedCourseIds?: number[];
  basePath?: string;
  dashboard?: boolean;
  campaign?: ActiveLearningCampaign | null;
  homeFeed?: { title: string; catalogLabel: string; excludedIds: number[] };
}) {
  const { t, locale } = useLanguage();
  const copy = publicExperienceCopy[locale].catalog;
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const [typedQuery, setTypedQuery] = useState(query.query);
  const [courses, setCourses] = useState(catalog.courses);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [offset, setOffset] = useState((query.page - 1) * catalog.pageSize + catalog.courses.length);
  const [total, setTotal] = useState(catalog.total);
  const hasMore = offset < total;

  const updateQuery = useCallback((changes: Partial<PublicCatalogQuery>) => {
    router.replace(publicCatalogHref({ ...query, page: 1 }, changes, basePath), { scroll: false });
  }, [basePath, query, router]);

  useEffect(() => {
    if (homeFeed) return;
    const timer = window.setTimeout(() => {
      if (typedQuery !== query.query) updateQuery({ query: typedQuery.trim().slice(0, 120) });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [homeFeed, typedQuery, query.query, updateQuery]);

  const loadMore = useCallback(async () => {
    if (!hasMore || pending.current) return;
    pending.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const client = createClient();
      const { data, error } = await client.rpc("search_public_published_learning_courses", {
        p_query: query.query || null,
        p_category: query.category || null,
        p_level: query.level || null,
        p_is_free: query.access === "all" ? null : query.access === "free",
        p_sort: query.sort,
        p_limit: catalog.pageSize,
        p_offset: offset,
      });
      if (error) throw error;
      const rows = (data ?? []) as PublicCatalogCourseRow[];
      if (rows.length) {
        const next = await withCourseRatings(client, rows.map(toCourse));
        setCourses((current) => [...current, ...next.filter((item) => !current.some((existing) => existing.id === item.id))]);
        setOffset(offset + rows.length);
      }
      setTotal(Number(rows[0]?.total_courses ?? offset));
    } catch {
      setLoadMoreError(true);
    } finally {
      pending.current = false;
      setIsLoadingMore(false);
    }
  }, [catalog.pageSize, hasMore, offset, query.access, query.category, query.level, query.query, query.sort]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loadMoreError || isLoadingMore || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) void loadMore();
    }, { rootMargin: "240px 0px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, isLoadingMore, loadMore, loadMoreError]);

  const courseHref = (slug: string) => `${dashboard ? "/dashboard/courses" : "/courses"}/${encodeURIComponent(slug)}`;
  const loadControl = hasMore ? (
    <div className="public-catalog-load-more" ref={sentinelRef} aria-live="polite">
      {isLoadingMore ? <p><span className="catalog-loader" aria-hidden="true" />{t("catalog.loadingMore")}</p> : (
        <button className="button button-secondary" type="button" onClick={() => void loadMore()}>
          {loadMoreError ? t("catalog.tryLoading") : t("catalog.browseMore")}
        </button>
      )}
    </div>
  ) : null;

  if (homeFeed) {
    const additionalCourses = courses.filter((course) => !homeFeed.excludedIds.includes(course.id));
    const endMarker = <div className={styles.homeEnd}><p className="results-end-marker">{t("catalog.end")}</p></div>;
    if (!additionalCourses.length && !hasMore) {
      return courses.length ? endMarker : null;
    }
    return (
      <section className={styles.homeFeed} aria-labelledby="home-course-feed">
        <div className={styles.resultsHeading}>
          <h2 id="home-course-feed">{homeFeed.title}</h2>
          <Link href={basePath}>{homeFeed.catalogLabel} <span aria-hidden="true">↗</span></Link>
        </div>
        <div className={styles.grid}>
          {additionalCourses.map((course, index) => (
            <PublishedCourseCard key={course.id} course={course} href={courseHref(course.slug)} index={index}
              authenticated={authenticated} isSaved={savedCourseIds.includes(course.id)} />
          ))}
        </div>
        {hasMore ? loadControl : endMarker}
      </section>
    );
  }
  const hasActiveFilters = Boolean(query.query || query.category || query.level || query.access !== "all");
  const showSubjectShelves = !dashboard && !hasActiveFilters && query.sort === "newest";
  const groups = new Map<string, PublishedCourse[]>();
  if (showSubjectShelves) {
    for (const course of courses) { const topic = course.category || t("catalog.fallbackCategory"); groups.set(topic, [...(groups.get(topic) ?? []), course]); }
  }
  const shelves = [...groups].filter(([, items]) => items.length > 1);
  const remaining = [...groups.values()].filter((items) => items.length === 1).flat();
  if (remaining.length) shelves.push([coursePresentationCopy[locale].more, remaining]);

  return <section className={`${styles.page} ${dashboard ? styles.dashboard : ""}`}>
    {dashboard ? <header className={styles.hero}><p className="eyebrow">{copy.eyebrow}</p><h1>{copy.title}</h1><p>{copy.intro}</p><div className={styles.topics} aria-label="Browse by subject">{categories.slice(0, 6).map((category) => <Link key={category} href={publicCatalogHref({ ...query, page: 1 }, { category }, basePath)} aria-current={query.category === category ? "page" : undefined}>{category}<span aria-hidden="true"> ↗</span></Link>)}</div>
      {dashboard && <div className={styles.catalogArt}>
        <DashboardSpotlightArt locale={locale} slides={[
          "/images/catalog-learner.webp",
          "/images/catalog-library.webp",
          "/images/catalog-design.webp",
        ]} />
      </div>}
    </header> : (
      <header className={styles.editorial}>
        <div>
          <p className="eyebrow">{locale === "fr" ? "Apprenez à votre rythme" : locale === "es" ? "Aprende a tu ritmo" : "Learning at your pace"}</p>
          <h1>{locale === "fr" ? <>Prenez le temps <em>d’apprendre.</em></> : locale === "es" ? <>Dedica tiempo a <em>aprender algo nuevo.</em></> : <>Make time for <em>a new skill.</em></>}</h1>
          <p>{copy.intro}</p>
        </div>
        <Image src="/images/subjects/editorial.webp" width={748} height={492} alt="" priority />
      </header>
    )}

    {!hasActiveFilters && query.page === 1 ? <LearningPathExplorer basePath={basePath} /> : null}

    {campaign && query.page === 1 && !hasActiveFilters ? <FeaturedLearningCampaign campaign={campaign} authenticated={authenticated} savedCourseIds={savedCourseIds} dashboard={dashboard} /> : null}

    <div className={styles.filterHeading}><h2>{copy.filters}</h2>{hasActiveFilters ? <Link href={basePath}>{copy.reset}<span aria-hidden="true"> ↗</span></Link> : null}</div>
    <div className={styles.controls} aria-label={t("catalog.filters")}>
      {dashboard ? <label className={styles.search}>{t("catalog.search")}<input name="q" type="search" value={typedQuery} placeholder={t("catalog.searchPlaceholder")} maxLength={120} onChange={(event) => setTypedQuery(event.target.value)} /></label> : null}
      <label>{t("catalog.category")}<select value={query.category} onChange={(event) => updateQuery({ category: event.target.value })}><option value="">{t("catalog.allCategories")}</option>{query.category && !categories.includes(query.category) ? <option value={query.category}>{query.category}</option> : null}{categories.map((category) => <option value={category} key={category}>{category}</option>)}</select></label>
      <label>{t("catalog.level")}<select value={query.level} onChange={(event) => updateQuery({ level: event.target.value })}><option value="">{t("catalog.allLevels")}</option>{levels.map((level) => <option value={level} key={level}>{level}</option>)}</select></label>
      <label>{t("catalog.access")}<select value={query.access} onChange={(event) => updateQuery({ access: event.target.value as PublicCatalogQuery["access"] })}><option value="all">{t("catalog.allAccess")}</option><option value="free">{t("catalog.free")}</option><option value="paid">{t("catalog.paid")}</option></select></label>
      <label>{t("catalog.sort")}<select value={query.sort} onChange={(event) => updateQuery({ sort: event.target.value as PublicCatalogQuery["sort"] })}><option value="newest">{t("catalog.newest")}</option><option value="title_asc">{t("catalog.titleAsc")}</option><option value="title_desc">{t("catalog.titleDesc")}</option></select></label>
      {dashboard && hasActiveFilters ? <Link className={styles.reset} href={basePath}>{t("catalog.reset")}</Link> : null}
    </div>

    {!dashboard && query.query ? <p className={styles.query}>{copy.query} <strong>“{query.query}”</strong></p> : null}

    {catalog.total === 0 ? dashboard ? <section className="course-empty-state catalog-empty-state"><p className="eyebrow">{t("catalog.noMatches")}</p><h2>{hasActiveFilters ? t("catalog.tryDifferent") : t("catalog.noCourses")}</h2><p>{hasActiveFilters ? t("catalog.clearFiltersCopy") : t("catalog.emptyCopy")}</p>{hasActiveFilters ? <Link className="button button-secondary" href={basePath}>{t("catalog.clearFilters")}</Link> : null}</section> : <EmptyState titleId="catalog-empty-title" icon="explore" eyebrow={t("catalog.noMatches")} title={hasActiveFilters ? t("catalog.tryDifferent") : t("catalog.noCourses")} description={hasActiveFilters ? t("catalog.clearFiltersCopy") : t("catalog.emptyCopy")} /> : <section aria-labelledby="public-catalog-title">
      <div className={styles.resultsHeading}><div><p className="eyebrow">{t("catalog.published")}</p><h2 id="public-catalog-title">{catalog.total} {catalog.total === 1 ? t("catalog.course") : t("catalog.courses")} {t("catalog.available")}</h2></div><p className="live-catalog-chip"><span aria-hidden="true" />{t("catalog.live")}</p></div>
      {showSubjectShelves ? shelves.map(([topic, items]) => <CourseShelf key={topic} title={topic} courses={items} authenticated={authenticated} savedCourseIds={savedCourseIds} />) : <div className={styles.grid}>{courses.map((course, index) => <PublishedCourseCard course={course} highlightQuery={query.query} href={courseHref(course.slug)} index={index} key={course.id} authenticated={authenticated} isSaved={savedCourseIds.includes(course.id)} />)}</div>}
      {loadControl}
    </section>}
  </section>;
}
