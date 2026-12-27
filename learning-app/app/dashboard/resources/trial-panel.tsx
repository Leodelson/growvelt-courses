"use client";
import {useCallback,useEffect,useState} from "react";
import dashboard from "@/app/components/learning/workspace.module.css";
import styles from "./workspace.module.css";

type Receipt={state:"pending"|"verified"|"reversed";url?:string;platform?:number;instructor?:number};
export default function Trial(){
 const [receipt,setReceipt]=useState<Receipt>();
 const [busy,setBusy]=useState(true);
 const [confirm,setConfirm]=useState(false);
 const [notice,setNotice]=useState("");
 const request=useCallback(async(action:"status"|"download"|"reverse",signal?:AbortSignal)=>{
   try{
     const res=await fetch("/dashboard/resources/actions",{method:"POST",cache:"no-store",
       signal,headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"trial-"+action})});
     if(!res.ok)throw Error();
     if(action==="download"){
       if(res.headers.get("Content-Type")!=="application/pdf")throw Error();
       const link=document.createElement("a");
       link.href=URL.createObjectURL(await res.blob());
       link.download="analytics-test.pdf";link.click();
       setTimeout(()=>URL.revokeObjectURL(link.href),30000);
     }else{
       const result=await res.json();
       if(new URLSearchParams(location.search).has("reference"))delete result.url;
       if(!signal?.aborted)setReceipt(result);
     }
   }catch{if(!signal?.aborted){setReceipt(undefined);setNotice("Trial unavailable. Check your invited learner account.");}}
   finally{if(!signal?.aborted){setBusy(false);setConfirm(false);}}
 },[]);
 function submit(action:"status"|"download"|"reverse"){
   setBusy(true);setNotice("");void request(action);
 }
 useEffect(()=>{
   const controller=new AbortController();
   const timer=window.setTimeout(()=>void request("status",controller.signal),0);
   return ()=>{window.clearTimeout(timer);controller.abort();};
 },[request]);
 return <section className={dashboard.page+" "+styles.shell}>
   <header className={dashboard.header}><div><p className="eyebrow">Private payment test</p>
   <h1>The Analytics Field Guide</h1><p>Use Paystack test details only. Your free copy stays in your library.</p></div></header>
   <fieldset disabled={busy}><div className={styles.cards}><article>
   <h2>₦4,000 · Test order</h2>
   <p role="status">{notice||(receipt?.state==="verified"?"Verified · Test download ready":receipt?.state==="reversed"?"Refund simulated · Test download revoked":receipt?"Awaiting manual verification. After paying once, ask the operator to verify, then refresh.":"Checking order…")}</p>
   {receipt?.state==="pending"&&receipt.url&&/^https:\/\/checkout\.paystack\.com\/[a-zA-Z0-9_-]+$/.test(receipt.url)&&
     <button onClick={()=>location.assign(receipt.url!)}>Open Paystack test checkout</button>}
   {receipt&&receipt.state!=="pending"&&<p>Instructor ₦{receipt.instructor?.toLocaleString()} · Growvelt ₦{receipt.platform?.toLocaleString()} · No real payout</p>}
   {receipt?.state==="verified"&&(confirm?<><p>This ends the test order. No money will move.</p><button onClick={()=>submit("reverse")}>Confirm simulation</button><button onClick={()=>setConfirm(false)}>Cancel</button></>:
     <><button onClick={()=>submit("download")}>Download test PDF</button><button onClick={()=>setConfirm(true)}>Simulate refund</button></>)}
   <button onClick={()=>submit("status")}>Refresh</button>
   </article></div></fieldset>
 </section>;
}
