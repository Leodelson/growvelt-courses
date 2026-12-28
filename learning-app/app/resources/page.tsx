import Link from "next/link";
import { PublicHeader } from "@/app/components/public-header";
import FooterWrapper from "@/app/components/FooterWrapper";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { resourceMarket } from "@/app/lib/resources/access";
import { publicPageMetadata } from "@/app/lib/seo";
import styles from "@/app/components/public/public-experience.module.css";
import css from "./resources.module.css";
import { ResourcePrice, type Feedback } from "./resource-price";
import { ResourceCover } from "./resource-cover";

export const dynamic = "force-dynamic";
export const metadata = publicPageMetadata({
  title: "Ebooks and Resources",
  description: "Discover ebooks, practical guides and printable worksheets from Growvelt instructors.",
  path: "/resources",
});
type Resource = Feedback & {cover?:string;id:string;title:string;summary:string;kind:string;naira:number};

async function listings() {
  const market = resourceMarket();
  if (!market.storefront || process.env.GROWVELT_RESOURCES === "off") return [];
  const {data,error} = await createAdminClient().rpc("resource_public_catalogue");
  if (error || !Array.isArray(data)) return null;
  return (data as Resource[]).filter(item => !item.naira || market.selling);
}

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
          const next = "/dashboard/resources?resource=" + encodeURIComponent(item.id);
          return <Link key={item.id} className={css.card} prefetch={false}
            href={signedIn ? next : "/sign-up?next=" + encodeURIComponent(next)}>
            <ResourceCover cover={item.cover} title={item.title} kind={item.kind}/>
            <span className={styles.eyebrow}>{item.kind} · PDF</span>
            <h2>{item.title}</h2><p>{item.summary}</p>
            <ResourcePrice item={item} show price={item.naira ? "₦"+item.naira.toLocaleString("en-NG") : "Free"}/>
            <span>{signedIn ? "View resource" : "Sign up to continue"} →</span>
          </Link>;
        })}</div> : <p className={css.card}>{items ? "No resources are available yet. Check back soon." : "Resources are temporarily unavailable. Please try again shortly."}</p>}
        <div className={styles.heroActions}>
          <Link className={styles.primary} href={signedIn ? "/dashboard/resources" : "/sign-in?next=%2Fdashboard%2Fresources"}>{signedIn ? "My resources" : "Sign in"}</Link>
        </div>
      </section>
    </main><FooterWrapper/>
  </div>;
}
