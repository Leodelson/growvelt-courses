import "server-only";
import {createAdminClient} from "@/app/lib/supabase/admin";
import {getPaystackConfig} from "@/app/lib/payments/paystack";
import {parsePaystackVerifiedTransaction} from "@/app/lib/payments/paystack-core";

type Domain="test"|"live";
type Fields=Record<string,unknown>;
const object=(x:unknown):Fields=>x&&typeof x==="object"?x as Fields:{};
const checkout=/^https:\/\/checkout\.paystack\.com\/[a-zA-Z0-9_-]+$/;
const ref=(id:string)=>"GRES-"+id.replaceAll("-","").toUpperCase();
const numeric=(x:unknown)=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0||typeof x==="string"&&/^[1-9]\d*$/.test(x);

async function settle(target:string,domain:Domain,op:string,evidence:Fields={}){
  const {data,error}=await createAdminClient().rpc("resource_settle",{target,domain,op,evidence});
  if(error||!data)throw Error("Settlement unavailable");
  return data;
}
async function provider(domain:Domain,path:string,body?:Fields){
  const config=domain==="live"?getPaystackConfig(!!body):undefined;
  if(domain==="live"&&body&&(!config?.liveLearnerCheckoutEnabled||process.env.RESOURCE_NGN_SALES!=="enabled"))throw Error("Checkout disabled");
  const key=domain==="test"?process.env.RESOURCE_PAYSTACK_TEST_KEY:config?.secretKey;
  if(!key?.startsWith("sk_"+domain+"_"))throw Error("Checkout disabled");
  const res=await fetch("https://api.paystack.co/"+path,{
    method:body?"POST":"GET",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
    body:body?JSON.stringify(body):undefined,redirect:"manual",cache:"no-store",signal:AbortSignal.timeout(12000)
  });
  // Workers supports manual redirects. Never forward the provider credentials.
  if(!res.ok)throw Error("Provider unavailable");
  const result=await res.json();
  if(result?.status!==true||!result.data)throw Error("Provider unavailable");
  return object(result.data);
}

export async function openOrder(domain:Domain,order:{id:string;email:string;price:number;url:string|null},requestUrl:string){
  const reference=ref(order.id);
  const callback=new URL("/dashboard/resources",requestUrl);
  if(domain==="live"&&!["https://www.growvelt.com","https://growvelt.com","https://learn.growvelt.com"].includes(callback.origin))throw Error();
  if(order.url&&checkout.test(order.url))return {url:order.url};
  const data=await provider(domain,"transaction/initialize",{email:order.email,amount:String(order.price),currency:"NGN",
    reference,callback_url:callback.href,metadata:{product:"resource_ngn",order:order.id}});
  const url=data.authorization_url;
  if(data.reference!==reference||typeof url!=="string"||!checkout.test(url))throw Error();
  await settle(order.id,domain,"url",{url});
  return {url};
}

export async function confirmOrder(domain:Domain,id:string){
  const reference=ref(id);
  const order=await settle(id,domain,"lookup");
  const data=await provider(domain,"transaction/verify/"+reference);
  // Paystack can report this before the separate refund notification arrives.
  // Freeze access immediately. Only a verified full refund can reverse earnings.
  if(data.reference===reference&&data.domain===domain&&data.currency==="NGN"&&
     (data.status==="reversal-pending"||data.status==="reversed")&&numeric(data.id)&&
     (!order.tx||order.tx===String(data.id))&&object(data.metadata).product==="resource_ngn"&&
     object(data.metadata).order===id){
    await settle(id,domain,"hold",{key:"verify-"+data.status+"-"+data.id});
    return {state:"review"};
  }
  const verified=parsePaystackVerifiedTransaction(data,reference,domain,"NGN");
  if(!verified.ok||verified.transaction.status!=="success"||object(data.metadata).product!=="resource_ngn"||
    object(data.metadata).order!==id||verified.transaction.requestedAmountMinor!==order.price)throw Error();
  const tx=verified.transaction;
  return settle(id,domain,"paid",{tx:tx.transactionId,amount:tx.amountMinor,price:tx.requestedAmountMinor,
    fee:tx.feesMinor,email:object(data.customer).email});
}

export async function checkRefund(domain:Domain,id:string,refund:unknown){
  if(!numeric(refund))throw Error();
  const order=await settle(id,domain,"lookup");
  const data=await provider(domain,"refund/"+refund);
  const original=object(data.transaction);
  if(!order.tx||String(data.id)!==String(refund)||data.domain!==domain||data.currency!=="NGN"||
    String(original.id??data.transaction)!==order.tx||String(data.transaction_reference??original.reference??ref(id))!==ref(id)
    ||Number(data.amount)!==order.charged||data.status!=="processed")throw Error();
  return settle(id,domain,"refund",{refund:String(refund),tx:order.tx,amount:order.charged});
}

export async function checkTransfer(domain:Domain,id:string,reference:string){
  if(!/^gres-[a-f0-9]{32}$/.test(reference))throw Error();
  const data=await provider(domain,"transfer/verify/"+reference);
  if(data.reference!==reference||data.currency!=="NGN"||data.domain!==domain||
    (data.status!=="success"&&data.status!=="reversed"))throw Error();
  return settle(id,domain,data.status==="success"?"settled":"reversed",{
    reference,recipient:object(data.recipient).recipient_code,amount:data.amount});
}

// Only called after the common handler authenticates the original webhook body.
export async function resourceEvent(payload:unknown,domain:Domain){
  const event=object(payload),data=object(event.data),kind=String(event.event);
  const reference=String(data.transaction_reference??data.merchant_transaction_reference??object(data.transaction).reference??data.reference);
  if(kind.startsWith("transfer.")&&/^gres-[a-f0-9]{32}$/.test(reference)){
    try{
      const {data:id,error}=await createAdminClient().rpc("resource_transfer_order",{transfer_ref:reference,domain});
      if(error||!id)throw Error();
      if(kind==="transfer.success"||kind==="transfer.reversed")await checkTransfer(domain,id,reference);
      return Response.json({received:true});
    }catch{return Response.json({received:false},{status:503});}
  }
  const match=/^GRES-([A-F0-9]{8})([A-F0-9]{4})([A-F0-9]{4})([A-F0-9]{4})([A-F0-9]{12})$/.exec(reference);
  if(!match)return null;
  const id=match.slice(1).join("-").toLowerCase();
  try{
    if(kind==="charge.success")await confirmOrder(domain,id);
    else if(kind.startsWith("refund.")||kind.startsWith("charge.dispute.")){
      await settle(id,domain,"hold",{key:kind+"-"+String(data.id)});
      if(kind==="refund.processed")await checkRefund(domain,id,data.id);
    }
    return Response.json({received:true});
  }catch{return Response.json({received:false},{status:503});}
}
