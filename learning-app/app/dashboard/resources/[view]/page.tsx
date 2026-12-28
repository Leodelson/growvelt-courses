import { notFound } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { resourceAccess } from "@/app/lib/resources/access";
import { isLearningAdmin } from "@/app/lib/admin/authorization";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import ResourceWorkspace from "../workspace";

export const metadata={title:"Digital resources",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";

export default async function ResourceManagementPage({params}:{params:Promise<{view:string}>}){
  const {data:{user},error}=await (await createClient()).auth.getUser();
  if(error||!user?.email_confirmed_at||!resourceAccess(user.id))notFound();
  const {view}=await params;
  if(view==="studio" && await isApprovedInstructor()) return <ResourceWorkspace view="Studio"/>;
  if(view==="review" && await isLearningAdmin()) return <ResourceWorkspace view="Review"/>;
  if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(view))return <ResourceWorkspace key={view} view="Explore" detailId={view}/>;
  notFound();
}
