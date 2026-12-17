import FooterWrapper from "@/app/components/FooterWrapper";
import { PublicHeader } from "@/app/components/public-header";
import { BlogPageContent } from "@/app/components/blog-page-content";
import { publicPageMetadata } from "@/app/lib/seo";

export const metadata = publicPageMetadata({
  title: "Growvelt Journal",
  description: "Read Growvelt articles on learning, teaching, design, business, hiring and career development.",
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
