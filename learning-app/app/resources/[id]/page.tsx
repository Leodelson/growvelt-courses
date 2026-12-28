import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PublicHeader } from "@/app/components/public-header";
import FooterWrapper from "@/app/components/FooterWrapper";
import { createClient } from "@/app/lib/supabase/server";
import styles from "@/app/components/public/public-experience.module.css";
import { listings } from "../listings";
import { ResourceDetail } from "../resource-detail";

export const dynamic="force-dynamic";

export default async function PublicResource({params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  const [items,auth]=await Promise.all([listings(),(await createClient()).auth.getUser()]);
  if(!items)throw Error("Resource catalog temporarily unavailable");
  const item=items.find(x=>x.id===id);
  if(!item)notFound();
  const next="/dashboard/resources/"+item.id;
  if(auth.data.user)redirect(next);
  return <div className={styles.publicPage}>
    <PublicHeader/>
    <main id="public-main" className={styles.wrap}>
      <ResourceDetail item={item} back="/resources">
        <Link className="button button-primary" href={"/sign-up?next="+encodeURIComponent(next)}>Sign up to continue</Link>
        <Link className="text-link" href={"/sign-in?next="+encodeURIComponent(next)}>Already have an account? Sign in</Link>
      </ResourceDetail>
    </main>
    <FooterWrapper/>
  </div>;
}
