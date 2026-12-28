import Link from "next/link";
import { PublicHeader } from "@/app/components/public-header";
import FooterWrapper from "@/app/components/FooterWrapper";
import { createClient } from "@/app/lib/supabase/server";
import { listings } from "./listings";
import { viewLabel } from "./resource-detail";
import { publicPageMetadata } from "@/app/lib/seo";
import styles from "@/app/components/public/public-experience.module.css";
import css from "./resources.module.css";
import { ResourcePrice } from "./resource-price";
import { ResourceCover } from "./resource-cover";

export const dynamic = "force-dynamic";
export const metadata = publicPageMetadata({
  title: "Ebooks and Resources",
  description: "Discover ebooks, practical guides and printable worksheets from Growvelt instructors.",
  path: "/resources",
});
export default async function Resources() {
  const [items,auth] = await Promise.all([listings(),(await createClient()).auth.getUser()]);
  const signedIn = Boolean(auth.data.user);
  return <div className={styles.publicPage}>
    <PublicHeader/>
    <main id="public-main" className={styles.wrap}>
      <section className={styles.section}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Growvelt · PDF library</p>
          <h1>Ebooks and resources</h1>
          <p className={styles.lede}>Find a guide, worksheet or ebook to use at your own pace. Paid resources are priced in naira. USD coming soon.</p>
        </div>
        {items?.length ? <div className={css.grid}>{items.map(item => {
          const next = (signedIn ? "/dashboard/resources/" : "/resources/") + item.id;
          return <Link key={item.id} className={css.card} prefetch={false}
            href={next}>
            <ResourceCover cover={item.cover} title={item.title} kind={item.kind}/>
            <span className={styles.eyebrow}>{item.kind} · PDF</span>
            <h2>{item.title}</h2><p>By {item.instructorName || "Growvelt instructor"}</p>
            <ResourcePrice item={item} show price={item.naira ? "₦"+item.naira.toLocaleString("en-NG") : "Free"}/>
            <span className="button button-primary">{viewLabel(item.kind)}</span>
          </Link>;
        })}</div> : <p className={css.card}>{items ? "No resources are available yet. Check back soon." : "Resources are temporarily unavailable. Please try again shortly."}</p>}
        <div className={styles.heroActions}>
          <Link className={styles.primary} href={signedIn ? "/dashboard/resources" : "/sign-in?next=%2Fdashboard%2Fresources"}>{signedIn ? "My resources" : "Sign in"}</Link>
        </div>
      </section>
    </main><FooterWrapper/>
  </div>;
}
