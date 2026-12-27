import { notFound } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { resourceAccess } from "@/app/lib/resources/access";
import ResourceWorkspace from "./workspace";

export const metadata={title:"Ebooks & Resources",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";

export default async function ResourcesPage(){
  const {data:{user},error}=await (await createClient()).auth.getUser();
  if(error||!user?.email_confirmed_at||!resourceAccess(user.id))notFound();
  return <ResourceWorkspace view="Explore"/>;
}
