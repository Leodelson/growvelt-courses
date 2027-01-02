import FooterWrapper from "@/app/components/FooterWrapper";
import { PublicHeader } from "@/app/components/public-header";
import { ContactPageContent } from "@/app/components/contact-page-content";
import { publicPageMetadata } from "@/app/lib/seo";

export const metadata = publicPageMetadata({
  title: "Contact Growvelt Support",
  brandedTitle: true,
  description: "Contact Growvelt for help with your account, courses, digital resources, teaching, team training, careers or partnerships.",
  path: "/contact",
});

export default function ContactPage() {
  return <div className="public-page contact-page">
    <PublicHeader />
    <ContactPageContent />
    <FooterWrapper />
  </div>;
}
