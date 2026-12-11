import { cache } from "react";
import { createClient } from "@/app/lib/supabase/server";
import { withCourseRatings, type CourseRating } from "./course-ratings";
import { PublicCatalogQuery, normalizePublicCatalogQuery, publicCatalogHref } from "@/app/lib/catalog/public-catalog-query";
import { normalizePublicCourseCopy } from "./public-course-copy";

export { normalizePublicCatalogQuery, publicCatalogHref };
export type { PublicCatalogQuery };

export type PublishedCourse = CourseRating & {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  category: string | null;
  level: string | null;
  isFree: boolean;
  priceAmount: number | null;
  priceCurrency: string | null;
  instructorName: string | null;
  providerName: string | null;
  providerSlug: string | null;
  providerVerified: boolean;
};

export type PublicCatalogResult = {
  courses: PublishedCourse[];
  total: number;
  pageSize: number;
};

export type ActiveLearningCampaign = {
  id: number;
  title: string;
  message: string;
  courses: PublishedCourse[];
};

type PublishedCourseRow = {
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
};

type PublicCatalogCourseRow = PublishedCourseRow & {
  total_courses: number;
};

type ActiveLearningCampaignCourseRow = PublishedCourseRow & {
  campaign_id: number;
  campaign_title: string;
  campaign_message: string;
};

const publicCatalogPageSize = 12;

function mapPublishedCourse(course: PublishedCourseRow): PublishedCourse {
  return {
    id: course.course_id,
    slug: course.slug,
    title: course.title,
    summary: normalizePublicCourseCopy(course.summary),
    category: course.category,
    level: course.level,
    isFree: course.is_free,
    priceAmount: course.price_amount,
    priceCurrency: course.price_currency,
    instructorName: course.instructor_name,
    providerName: course.provider_name,
    providerSlug: course.provider_slug,
    providerVerified: course.provider_verified,
  };
}

type PublishedCourseDetailRow = {
  course_id: number;
  slug: string;
  course_title: string;
  summary: string | null;
  description: string | null;
  category: string | null;
  level: string | null;
  is_free: boolean;
  price_amount: number | null;
  price_currency: string | null;
  instructor_name: string | null;
  provider_name: string | null;
  provider_slug: string | null;
  provider_verified: boolean;
  published_at: string | null;
  module_id: number | null;
  module_title: string | null;
  module_position: number | null;
  lesson_id: number | null;
  lesson_title: string | null;
  lesson_type: "video" | "text" | "quiz" | "project" | null;
  is_preview: boolean | null;
  preview_text_content: string | null;
  preview_video_provider: string | null;
  preview_video_reference: string | null;
  preview_video_visibility: string | null;
  preview_duration_seconds: number | null;
  lesson_position: number | null;
};

export type PublishedCourseDetail = PublishedCourse & {
  description: string | null;
  publishedAt: string | null;
  modules: Array<{
    id: number;
    title: string;
    position: number;
    lessons: Array<{
      id: number;
      title: string;
      type: "video" | "text" | "quiz" | "project";
      isPreview: boolean;
      preview: {
        textContent: string | null;
        videoProvider: string | null;
        videoReference: string | null;
        videoVisibility: string | null;
        durationSeconds: number | null;
      } | null;
    }>;
  }>;
};

export async function listPublishedLearningCourses(): Promise<PublishedCourse[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_published_learning_courses", { p_limit: 24, p_offset: 0 });
  if (error) throw new Error("Unable to load published courses.");
  return withCourseRatings(supabase, ((data ?? []) as PublishedCourseRow[]).map(mapPublishedCourse));
}

export async function listPublicVerifiedProviderCourses(providerSlug: string): Promise<PublishedCourse[]> {
  const { data, error } = await (await createClient()).rpc("list_public_learning_provider_courses", { p_provider_slug: providerSlug, p_limit: 12 });
  if (error) throw new Error("Unable to load this provider's courses.");
  return withCourseRatings(await createClient(), ((data ?? []) as PublishedCourseRow[]).map((course) => ({ ...mapPublishedCourse(course), providerName: null, providerSlug: null, providerVerified: false })));
}

export async function searchPublicPublishedLearningCourses(query: PublicCatalogQuery): Promise<PublicCatalogResult> {
  const { data, error } = await (await createClient()).rpc("search_public_published_learning_courses", {
    p_query: query.query || null,
    p_category: query.category || null,
    p_level: query.level || null,
    p_is_free: query.access === "all" ? null : query.access === "free",
    p_sort: query.sort,
    p_limit: publicCatalogPageSize,
    p_offset: (query.page - 1) * publicCatalogPageSize,
  });
  if (error) throw new Error("Unable to load published courses.");
  const rows = (data ?? []) as PublicCatalogCourseRow[];
  return {
    courses: await withCourseRatings(await createClient(), rows.map(mapPublishedCourse)),
    total: rows[0]?.total_courses ?? 0,
    pageSize: publicCatalogPageSize,
  };
}

export async function getActiveLearningEditorialCampaign(): Promise<ActiveLearningCampaign | null> {
  const { data, error } = await (await createClient()).rpc("list_active_learning_editorial_campaign");
  // The featured shelf is optional. If the application is deployed before its
  // additive campaign migration, keep the existing catalog usable and fail closed.
  if (error) return null;
  const rows = (data ?? []) as ActiveLearningCampaignCourseRow[];
  const first = rows[0];
  if (!first) return null;
  return {
    id: first.campaign_id,
    title: first.campaign_title,
    message: first.campaign_message,
    courses: await withCourseRatings(await createClient(), rows.map(mapPublishedCourse)),
  };
}

const extraSubjectBatch = 24;
const extraSubjectBatches = 2;
const subjectCacheDuration = 2 * 60 * 1000;
let subjectCache: { key: string; expiresAt: number; categories: string[] } | undefined;

export async function listPublicLearningSubjects(firstPage: PublicCatalogResult, locale: string): Promise<string[]> {
  const subjects = new Map<string, string>();
  const add = (category: string | null) => {
    const label = category?.trim();
    if (label && !subjects.has(label.toLowerCase())) subjects.set(label.toLowerCase(), label);
  };
  for (const course of firstPage.courses) add(course.category);

  // Keep Home discovery bounded as the catalog grows. Cache only public labels in the warm worker.
  if (firstPage.courses.length < firstPage.total) {
    const key = [firstPage.total, ...firstPage.courses.map((course) => course.id)].join(":");
    if (subjectCache?.key === key && subjectCache.expiresAt > Date.now()) {
      for (const category of subjectCache.categories) add(category);
    } else {
      const client = await createClient();
      const end = Math.min(firstPage.total, firstPage.courses.length + extraSubjectBatch * extraSubjectBatches);
      for (let offset = firstPage.courses.length; offset < end; offset += extraSubjectBatch) {
        const { data, error } = await client.rpc("search_public_published_learning_courses", {
          p_sort: "newest",
          p_limit: extraSubjectBatch,
          p_offset: offset,
        }).select("category");
        if (error || !Array.isArray(data) || data.length === 0) break;
        for (const row of data as { category: string | null }[]) add(row.category);
      }
      subjectCache = { key, expiresAt: Date.now() + subjectCacheDuration, categories: [...subjects.values()] };
    }
  }
  return [...subjects.values()].sort((a, b) => a.localeCompare(b, locale));
}

// Metadata and the public course page request the same detail in one render.
// Share that read so we avoid repeating the course and rating RPCs per request.
export const getPublishedLearningCourse = cache(async (slug: string): Promise<PublishedCourseDetail | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_published_learning_course_by_slug", { p_slug: slug });
  if (error) throw new Error("Unable to load this published course.");
  const rows = (data ?? []) as PublishedCourseDetailRow[];
  const first = rows[0];
  if (!first) return null;

  const modules = new Map<number, PublishedCourseDetail["modules"][number]>();
  for (const row of rows) {
    if (row.module_id === null || row.module_title === null) continue;
    const courseModule = modules.get(row.module_id) ?? { id: row.module_id, title: row.module_title, position: row.module_position ?? 0, lessons: [] };
    if (row.lesson_id !== null && row.lesson_title !== null && (row.lesson_type === "video" || row.lesson_type === "text" || row.lesson_type === "quiz" || row.lesson_type === "project")) {
      courseModule.lessons.push({
        id: row.lesson_id,
        title: row.lesson_title,
        type: row.lesson_type,
        isPreview: Boolean(row.is_preview),
        preview: row.is_preview ? {
          textContent: row.preview_text_content,
          videoProvider: row.preview_video_provider,
          videoReference: row.preview_video_reference,
          videoVisibility: row.preview_video_visibility,
          durationSeconds: row.preview_duration_seconds,
        } : null,
      });
    }
    modules.set(row.module_id, courseModule);
  }

  const [rating] = await withCourseRatings(supabase, [{ id: first.course_id }]);
  return {
    id: first.course_id,
    slug: first.slug,
    title: first.course_title,
    summary: normalizePublicCourseCopy(first.summary),
    description: normalizePublicCourseCopy(first.description),
    category: first.category,
    level: first.level,
    isFree: first.is_free,
    priceAmount: first.price_amount,
    priceCurrency: first.price_currency,
    instructorName: first.instructor_name,
    providerName: first.provider_name,
    providerSlug: first.provider_slug,
    providerVerified: first.provider_verified,
    publishedAt: first.published_at,
    modules: [...modules.values()],
    averageRating: rating?.averageRating,
    ratingCount: rating?.ratingCount,
  };
});

export async function getRelatedLearningCourses(course: PublishedCourse): Promise<PublishedCourse[]> {
  // Use the same public RPC boundary as Explore: private/test courses never become recommendations.
  const query = normalizePublicCatalogQuery({ category: course.category ?? "" });
  const matching = await searchPublicPublishedLearningCourses(query);
  const choices = matching.courses.filter((item) => item.id !== course.id);
  if (choices.length >= 4) return choices.slice(0, 4);
  const recent = await listPublishedLearningCourses();
  const seen = new Set([course.id, ...choices.map((item) => item.id)]);
  return [...choices, ...recent.filter((item) => !seen.has(item.id))].slice(0, 4);
}
