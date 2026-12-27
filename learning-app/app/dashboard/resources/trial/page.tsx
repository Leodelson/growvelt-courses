import { notFound } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { resourceAccess } from "@/app/lib/resources/access";
import Trial from "../trial-panel";

export const metadata={title:"Private payment test",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";

export default async function ResourcesPage(){
  const {data:{user},error}=await (await createClient()).auth.getUser();
  if(error||!user?.email_confirmed_at||!resourceAccess(user.id))notFound();
  return <Trial/>;
}
