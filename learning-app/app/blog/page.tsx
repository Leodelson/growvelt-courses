import FooterWrapper from "@/app/components/FooterWrapper";
import { PublicHeader } from "@/app/components/public-header";
import { BlogPageContent } from "@/app/components/blog-page-content";
import { publicPageMetadata } from "@/app/lib/seo";

export const metadata = publicPageMetadata({
  title: "Learning Blog: Skills, Courses and Career Advice",
  description: "Read Growvelt articles on online learning, practical skills, data, technology, and career development.",
  path: "/blog",
});

export default function BlogPage() {
  return (
    <div className="public-page blog-page">
      <PublicHeader />
      <BlogPageContent />
      <FooterWrapper />
    </div>
  );
}
