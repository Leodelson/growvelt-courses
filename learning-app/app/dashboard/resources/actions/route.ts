import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { isLearningBrowserOrigin } from "@/app/lib/security/request-origin";
import { readBoundedJsonObject, JsonBodyError } from "@/app/lib/security/json-body";
import { resourceAccess,resourceMarket } from "@/app/lib/resources/access";
import { validCover } from "@/app/lib/resources/cover";
import { notifyResourceReview } from "@/app/lib/email/resource-review";

const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const actions=new Set(["rate","like","list","save","approve","reject","block","publish","withdraw","claim","review_file","download"]);
const bucket="learning-resource-quarantine";
async function sha256(bytes:Uint8Array<ArrayBuffer>){
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("");
}
async function pdf(request:Request){
  const n=Number(request.headers.get("content-length"));
  if(!request.body||!Number.isInteger(n)||n<10||n>10_000_000)throw Error("Invalid length");
  const bytes=new Uint8Array(n);
  let offset=0;
  const reader=request.body.getReader();
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    if(value.length+offset>n){await reader.cancel();throw Error("Over limit");}
    bytes.set(value,offset);
    offset+=value.length;
  }
  const text=new TextDecoder();
  if(offset!==n||text.decode(bytes.subarray(0,5))!=="%PDF-"||!text.decode(bytes.slice(-1024)).trimEnd().endsWith("%%EOF"))throw Error("Invalid PDF");
  return bytes;
}

export async function POST(request:Request){
  const origin=request.headers.get("origin");
  if(!origin||!isLearningBrowserOrigin(request))return respond({},403);
  try{
    const {data:{user},error}=await (await createClient()).auth.getUser();
    if(error||!user?.email_confirmed_at||!resourceAccess(user.id))return respond({},403);
    const admin=createAdminClient();
    const {domain,storefront,selling}=resourceMarket();
    async function call(operation:string,payload:Record<string,unknown>={}){
      const params={principal:user!.id,operation,payload};
      const release=domain==="live"&&storefront&&["submit","approve","reject"].includes(operation);
      const covered=domain==="live"&&storefront&&["save","list","like","rate"].includes(operation);
      const result=covered?await admin.rpc("resource_library_action",params):release?await admin.rpc("resource_release_action",{...params,checkout_enabled:selling}):
        domain?await admin.rpc("resource_market",{...params,domain,storefront}):
        await admin.rpc("learning_resource_private",params);
      if(result.error?.code==="P7301")throw new Error("Payout eligibility");
      if(result.error?.code==="P7101")throw new Error("Seller unavailable");
      if(result.error||!result.data)throw Error("Denied");
      return result.data;
    }
    if(request.headers.get("content-type")==="application/pdf"){
      const consent=request.headers.get("x-resource-rights");
      if(consent!==(domain?"market-v1":"pilot-v1"))return respond({},400);
      const bytes=await pdf(request);
      const digest=await sha256(bytes);
      const {key,notice}=await call("submit",{id:request.headers.get("x-resource-id"),revision:request.headers.get("x-resource-revision"),
        rights:true,consent,bytes:bytes.length,digest});
      const upload=await admin.storage.from(bucket).upload(key,bytes,{contentType:"application/pdf",upsert:false,cacheControl:"0"});
      if(upload.error)return respond({message:"Check the upload status. If incomplete, retry with the same PDF."},409);
      if(notice)return respond({ok:true,notified:await notifyResourceReview("submit",notice)});
      if(!domain&&digest==="cdc4c4dc3bf6cf3cc88bf25c2dcbc3afc7e6b01dac470d402d19345062cf4ad2"){
        await call("sample_receipt",{id:request.headers.get("x-resource-id")});
        return respond({ok:true,sample:true});
      }
      return respond({ok:true});
    }
    const withCover=request.headers.get("x-resource-cover")==="1";
    const {action,id,...fields}=await readBoundedJsonObject(request,withCover?40960:8192);
    if(withCover&&action!=="save")return respond({},400);
    if("cover" in fields&&(action!=="save"||domain!=="live"||!storefront||(fields.cover!==""&&!validCover(fields.cover))))return respond({message:"Please choose a valid cover image."},400);
    const trial=action==="trial-status"||action==="trial-download"||action==="trial-reverse";
    let trialFile;
    if(domain&&trial)return respond({},403);
    if(domain&&typeof action==="string"&&["start","verify","reserve","hold","reconcile"].includes(action)){
      if(typeof id!=="string"||!id||(action==="start"&&!selling))return respond({},403);
      const order=await call(action,{id});
      if(action==="reserve"||action==="hold")return respond({ok:true});
      const market=await import("@/app/lib/resources/market");
      // The public Cloudflare forwarder uses an internal Worker URL. Origin
      // has already passed the same-origin/production forwarder check above.
      if(action==="start")return respond(await market.openOrder(domain,order,origin));
      if(action==="verify"){
        const result=await market.confirmOrder(domain,order.id);
        return result.state==="paid"?respond({ok:true}):respond({message:"Payment under review. Please contact support."},409);
      }
      if(fields.refund)return respond(await market.checkRefund(domain,order.id,fields.refund));
      return respond(await market.checkTransfer(domain,order.id,order.transfer));
    }
    if(trial){
      const receipt=await admin.rpc("learning_resource_trial",{principal:user.id,operation:action.slice(6)});
      if(receipt.error||!receipt.data)return respond({},403);
      if(action!=="trial-download")return respond(receipt.data);
      trialFile=receipt.data;
    }
    if(typeof action!=="string"||(!trial&&!actions.has(action)))return respond({},400);
    if((action==="like"||action==="rate")&&(domain!=="live"||!storefront))return respond({},403);
    if(action==="list"){
      if(domain==="live"&&storefront){
        const {data,error}=await admin.rpc("resource_catalogue_with_authors",{principal:user.id});
        if(error||!data)throw Error("Listing unavailable");
        return respond({...data,checkout:Boolean(selling&&data.checkout)});
      }
      const data=await call("list");
      return respond({...data,checkout:Boolean(selling&&data.checkout)});
    }
    if(domain&&action==="publish"&&!selling)fields.freeOnly=true;
    const result=trialFile??await call(action,{id,...fields});
    if(action==="approve"||action==="reject"){
      return respond({ok:true,published:action==="approve"&&Boolean(result.notice),
        notified:result.notice?await notifyResourceReview(action,result.notice):undefined});
    }
    if(action==="download"||action==="review_file"||action==="trial-download"){
      // Verify the exact bytes delivered. Never pass a reusable storage URL to the browser.
      const file=await admin.storage.from(bucket).download(result.key);
      if(file.error||!file.data||file.data.size!==result.bytes||file.data.size>10_000_000)return respond({},409);
      const bytes=new Uint8Array(await file.data.arrayBuffer());
      if(await sha256(bytes)!==result.digest)return respond({},409);
      return new Response(bytes,{headers:{"Content-Type":"application/pdf","Cache-Control":"private, no-store",
        "Content-Disposition":'attachment; filename="growvelt-resource.pdf"',"X-Content-Type-Options":"nosniff"}});
    }
    return respond(result);
  }catch(error){
    if(error instanceof Error&&error.message==="Payout eligibility")return respond({message:"Paid sales are unavailable for this resource. No checkout was started."},409);
    if(error instanceof Error&&error.message==="Seller unavailable")return respond({message:"Check naira checkout and the instructor’s payout profile. This resource is still awaiting review."},409);
    if(error instanceof JsonBodyError)return respond({},error.status);
    return respond({message:"Unable to confirm this action. Refresh and check the current status before retrying."},409);
  }
}
