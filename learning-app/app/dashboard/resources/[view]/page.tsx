import { notFound } from "next/navigation";
import { createClient } from "@/app/lib/supabase/server";
import { resourceAccess, resourceMarket } from "@/app/lib/resources/access";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isLearningAdmin } from "@/app/lib/admin/authorization";
import { isApprovedInstructor } from "@/app/lib/instructor/authorization";
import ResourceWorkspace, { type Listing } from "../workspace";

export const metadata={title:"Digital resources",robots:{index:false,follow:false}};
export const dynamic="force-dynamic";

// Use the same scoped read as the list action, but never serialize the instructor
// workspace, sales, or unrelated library items into a detail page.
async function initialDetail(principal:string,id:string):Promise<Listing|undefined>{
  const {domain,storefront,selling}=resourceMarket();
  if(domain!=="live"||!storefront)return;
  try{
    const {data,error}=await createAdminClient().rpc("resource_catalogue_with_authors",{principal});
    if(error||!Array.isArray(data?.catalogue))return;
    const item=(data as Listing).catalogue.find(x=>x.id===id);
    return {
      market:domain,publicCatalog:true,active:data.active===true,checkout:Boolean(selling&&data.checkout),
      instructor:false,reviewer:false,studio:[],catalogue:item?[item]:[]
    };
  }catch{
    // The normal authenticated browser read can retry a transient failure.
    return;
  }
}

export default async function ResourceManagementPage({params,searchParams}:{
  params:Promise<{view:string}>;
  searchParams:Promise<Record<string,string|string[]|undefined>>;
}){
  const {data:{user},error}=await (await createClient()).auth.getUser();
  if(error||!user?.email_confirmed_at||!resourceAccess(user.id))notFound();
  const {view}=await params;
  if(view==="studio" && await isApprovedInstructor()) return <ResourceWorkspace view="Studio"/>;
  if(view==="review" && await isLearningAdmin()) return <ResourceWorkspace view="Review"/>;
  if(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(view)){
    const query=await searchParams;
    const id=view.toLowerCase();
    const initial=query.reference||query.trxref?undefined:await initialDetail(user.id,id);
    return <ResourceWorkspace key={id} view="Explore" detailId={id} initial={initial}/>;
  }
  notFound();
}
