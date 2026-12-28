"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import { ResourceDetail, viewLabel, type Resource } from "@/app/resources/resource-detail";
import styles from "./workspace.module.css";
import dashboard from "@/app/components/learning/workspace.module.css";
import { EmptyState } from "@/app/components/ui/empty-state";
import { DashboardSpotlightArt } from "@/app/components/learning/dashboard-spotlight-art";
import { useLanguage } from "@/app/components/language-provider";
import home from "@/app/components/learning/dashboard-home.module.css";
import { CoverInput } from "./cover-input";
import { ResourceCover } from "@/app/resources/resource-cover";
import ResourceLoading from "./loading";
import { CardActionMenu } from "@/app/components/ui/card-action-menu";
import { ResourcePrice } from "@/app/resources/resource-price";
import { Ban, Plus, Star, Check, Download, EyeOff, Pencil, Send, X } from "lucide-react";

type Item=Resource & {status:string;revision:number;
  owned:boolean;published:boolean;mine:boolean;pending?:string;receipt?:string;paymentState?:string};
type Sale={id:string;title:string;state:string;earning:number;price:number;payout:string;transfer?:string;recipient?:string;transaction_id?:string;release:string;charged:number};
export type Listing={market?:"test"|"live";publicCatalog?:boolean;sales?:Sale[];active:boolean;instructor:boolean;reviewer:boolean;checkout:boolean;catalogue:Item[];studio:Item[]};
const amount=(n:number)=>n?"₦"+n.toLocaleString("en-NG"):"Free";
async function send(action:string,fields:Record<string,unknown>={},file?:File){
  const res=await fetch("/dashboard/resources/actions",{method:"POST",cache:"no-store",headers:file?
    {"Content-Type":"application/pdf","X-Resource-Id":String(fields.id),"X-Resource-Revision":String(fields.revision),"X-Resource-Rights":String(fields.consent||"pilot-v1")}:
    {"Content-Type":"application/json",...(fields.cover?{"X-Resource-Cover":"1"}:{})},body:file||JSON.stringify({action,...fields})});
  if(res.ok&&(action==="download"||action==="review_file")&&res.headers.get("content-type")==="application/pdf"){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(await res.blob());
    link.download="growvelt-resource.pdf";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return {downloaded:true};
  }
  const result=await res.json();
  if(!res.ok)throw Error(result.message||"This action is unavailable. Check your access and try again.");
  return result;
}

export default function ResourceWorkspace({view,detailId,initial}:{detailId?:string;view?:"Explore"|"Studio"|"Review";initial?:Listing}){
  const [data,setData]=useState<Listing|undefined>(initial);
  const [tab,setTab]=useState<string>(view??"Explore");
  const {locale}=useLanguage();
  const [search,setSearch]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [edit,setEdit]=useState<Item|null>();
  useEffect(()=>{
    if(initial)return;
    let active=true;
    send("list").then(async(value:Listing)=>{
      if(!active)return;
      const params=new URLSearchParams(location.search);
      const selected=params.get("resource");
      if(view==="Explore"&&selected){
        const item=value.catalogue.find(x=>x.id===selected&&x.published);
        if(item)setSearch(item.title);
      }
      const ref=params.get("reference")||params.get("trxref");
      const pending=value.catalogue.filter(x=>x.pending);
      const order=ref?pending.find(x=>"GRES-"+x.pending?.replaceAll("-","").toUpperCase()===ref||"GR-"+x.pending===ref):detailId?undefined:pending.length===1?pending[0]:undefined;
      if((!view||view==="Explore")&&(value.checkout||value.market)&&order){
        try{
          await send("verify",{id:order.pending});
          value=await send("list");
          if(!active)return;
          setTab("My Resources");
          setNotice("Payment verified. Your PDF is ready.");
        }catch{
          if(active)setNotice("Payment not yet confirmed. Check the status before resuming checkout.");
        }
      }
      if(active){
        if(ref&&value.catalogue.some(x=>x.owned&&x.receipt&&"GRES-"+x.receipt.replaceAll("-","").toUpperCase()===ref))setTab("My Resources");
        setData(value);
      }
    }).catch(()=>{if(active)setNotice("Unable to load resources. Check your access or refresh.");});
    return ()=>{active=false;};
  },[view,detailId,initial]);
  async function run(action:string,fields:Record<string,unknown>={},file?:File){
    if(busy)return;
    setBusy(true);setNotice("");
    try{
      const result=await send(action,fields,file);
      if(result.url){window.location.assign(result.url);return;}
      if(result.downloaded){setNotice("Download started.");return;}
      setEdit(undefined);
      if(action==="verify"||action==="claim"){setTab("My Resources");setSearch("");}
      const message=action==="claim"?"Added to My Resources.":action==="rate"?"Rating saved.":action==="like"?(fields.liked?"Liked.":"Like removed."):result.published?"Approved and published.":action==="reject"?"Submission rejected.":result.sample?"Sample ready for independent review.":action==="submit"?"PDF quarantined. Independent review follows scanning.":action==="verify"?"Payment verified. Your PDF is ready.":"Saved.";
      setNotice(message+(result.notified===false?" Email delivery was not confirmed. Do not repeat the action.":""));
    }catch(error){setNotice(action==="verify"?"Payment not confirmed. If you were charged, contact support before trying again.":error instanceof Error?error.message:"Request failed.");}
    finally{
      try{setData(await send("list"));}catch{setData(undefined);setNotice("Refresh to check your current access.");}
      setBusy(false);
    }
  }
  const studio=tab==="Studio",review=tab==="Review";
  const tabs=view==="Review"?["Review","Published"]:view==="Studio"?[]:
    ["Explore","My Resources",...(!view&&data?.instructor?["Studio"]:[]),...(!view&&data?.reviewer?["Review"]:[])];
  if(data&&view==="Studio"&&!data.instructor)return <p role="status">Resource publishing is currently limited to invited instructors. Contact Growvelt support to request access.</p>;
  if(data&&view==="Review"&&!data.reviewer)return <p role="alert">This workspace is unavailable for your account.</p>;
  const list=data?(studio||review?data.studio.filter(x=>studio?x.mine:!x.mine&&x.status==="Review"):
    data.catalogue.filter(x=>tab==="Explore"?x.published||x.pending:tab==="Published"?x.published:x.owned)):[];
  const results=list.filter(x=>[x.title,x.kind,x.summary].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  if(!data&&!notice)return <ResourceLoading/>;
  if(detailId){
    const item=data?.catalogue.find(x=>x.id===detailId&&(x.published||x.owned||x.pending||x.paymentState));
    if(!item)return <section className={styles.shell}>
      <Link href="/dashboard/resources">← Back to Ebooks & Resources</Link>
      <p role="status">{notice||"This resource is no longer available."}</p>
    </section>;
    const action=(op:string,label:string,id=item.id)=><button type="button" disabled={busy}
      className="button button-primary" onClick={()=>run(op,{id})}>{busy?"Please wait…":label}</button>;
    return <ResourceDetail item={item} back="/dashboard/resources">
      {notice&&<p role="status">{notice}</p>}
      {item.paymentState?<p>{item.paymentState}</p>:item.owned?<>{action("download","Download PDF")}
        {item.receipt&&<p>Receipt · {item.receipt}</p>}</>:item.mine?<p>This is your resource.</p>:
        item.pending?<>
          {data?.active&&item.published&&data.checkout&&action(data.market?"start":"resume","Resume checkout",data.market?item.id:item.pending)}
          {!item.published&&<p>This resource is no longer for sale.</p>}
          {(data?.checkout||data?.market)&&action("verify","Verify payment",item.pending)}
        </>:!data?.active?<p>Resource access is temporarily paused.</p>:
          !item.naira?action("claim","Add to My Resources"):
          data.checkout?action("start",data.market==="live"?"Buy for "+amount(item.naira):"Test checkout"):<p>Checkout unavailable</p>}
    </ResourceDetail>;
  }
  const empty=search.trim()?["No matching resources","Try a different title, format or keyword."]:
    studio?["Create your first resource","Start with a worksheet, guide or ebook. You can save a draft before uploading a PDF."]:
    review?["No resources awaiting review","Submissions appear here after they pass the file checks."]:
    tab==="My Resources"?["Your library is empty","Add a resource from Explore to download it here."]:
    ["No resources published yet","Check back for worksheets, guides and ebooks. Your course files are still in the classroom."];
  return <section className={dashboard.page+" "+styles.shell} style={view==="Explore"?{containerType:"inline-size"}:undefined}>
    <header className={view==="Explore"?home.spotlight:dashboard.header}><div className={view==="Explore"?home.spotlightContent:undefined}><p className="eyebrow">{data?.publicCatalog?"Growvelt":data?.market==="test"?"Private test · No real payments":"Private preview"}</p><h1>{view==="Studio"?"My Resources":view==="Review"?"Resource Reviews":"Ebooks & Resources"}</h1>
      <p>{view==="Studio"?"Create and manage standalone PDFs.":view==="Review"?"Inspect scanned PDFs before approving them.":data?.checkout&&data.market==="live"?"Buy study materials in naira and download them from My Resources.":data?.checkout?"Try a sample purchase in Paystack test mode.":"Find and save free study materials. Payments are off."}</p>
      {view==="Explore"&&tab==="Explore"&&<p>USD payments coming soon.</p>}</div>
      {studio&&data?.active&&edit===undefined&&<button disabled={busy} className="button button-primary" onClick={()=>{setEdit(null);setSearch("");setNotice("");}}><Plus size={18} aria-hidden="true"/>New resource</button>}
      {view==="Explore"&&<DashboardSpotlightArt locale={locale} slides={["/images/resource-reader-0.webp","/images/resource-reader-1.webp","/images/resource-reader-2.webp"]}/>}
    </header>
    {(notice||data?.active===false)&&<p role="status">{notice||"New uploads are paused."}</p>}
    {!data&&<button onClick={()=>location.reload()}>Try again</button>}
    {data&&<fieldset disabled={busy}>
      {edit===undefined&&tabs.length>0&&<nav aria-label="Resource views">{tabs.map(t=>
        <button key={t} aria-pressed={t===tab} onClick={()=>{setTab(t);setSearch("");setEdit(undefined);setNotice("");}}>{t==="Review"&&view?"Awaiting review":t}</button>)}</nav>
      }
      {edit===undefined&&list.length>0&&<div className={dashboard.toolbar+" "+styles.search}>
        <label>Search resources<input type="search" maxLength={120} placeholder="Search by title, format or keyword" value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <button type="button" onClick={()=>setSearch("")}>Reset</button>
      </div>}
      {studio&&!data.checkout&&!data.market&&<p className={styles.sample}>Only free resources can be published. <a href="/dashboard/resources/sample" download>Download sample worksheet</a> and upload it unchanged for review. Other PDFs wait for a manual scan.</p>}
      {studio&&edit!==undefined&&<form key={edit?.id||"new"} onSubmit={e=>{
        e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
        if(data.market&&Number(fields.naira)>0&&Number(fields.naira)<100)return setNotice("Enter at least ₦100, or 0 for free.");
        void run("save",{...fields,id:edit?.id,revision:edit?.revision,naira:Number(fields.naira)});
      }}>
        <h2>{edit?.status==="Rejected"?"Edit rejected resource":edit?"Edit draft":"New resource"}</h2>
        {edit?.status==="Rejected"&&<p>Save your changes, then upload the corrected PDF for a new scan and review.</p>}
        <small style={{gridColumn:"1 / -1"}}>Design your ebook or worksheet first. Save these details, then upload the finished PDF from its card.</small>
        <label>Title<input name="title" defaultValue={edit?.title} required maxLength={120}/></label>
        <label>Description<textarea name="summary" defaultValue={edit?.summary} required maxLength={800}/></label>
        <label>Format<select name="kind" defaultValue={edit?.kind}>{["Worksheet","Ebook","Template","Guide","Study notes"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Price in naira (NGN) · 0 for free<input name="naira" type="number" required min="0" max="1000000" defaultValue={edit?.naira??0} aria-describedby="resource-currency"/></label>
        <small id="resource-currency">{data.market&&"Use 0 for free or at least ₦100 for a paid resource. "}USD payments coming soon.</small>
        {data.publicCatalog?<CoverInput initial={edit?.cover} onCancel={()=>setEdit(undefined)}/>:<><button>Save draft</button><button type="button" onClick={()=>setEdit(undefined)}>Cancel</button></>}
      </form>}
      {edit===undefined&&!results.length&&<EmptyState titleId="resource-empty" icon="courses" title={empty[0]} description={empty[1]}/>}
      <div className={styles.cards+" "+styles.library}>{edit===undefined&&results.map(x=>{
        const identity={id:x.id,revision:x.revision};
        const button=(op:string,label:string)=><button onClick={()=>run(op,identity)}>{label}</button>;
        const learner=!studio&&!review&&tab!=="Published";
        const libraryAction=learner&&x.owned&&!x.paymentState?
          <button onClick={()=>run("download",identity)}><Download size={16}/>Download PDF</button>:null;
        const actions=studio&&data.active?(
          x.status==="Rejected"&&data.publicCatalog?<button onClick={()=>setEdit(x)}><Pencil size={16}/>Edit rejected resource</button>:
          x.status==="Draft"?<button onClick={()=>setEdit(x)}><Pencil size={16}/>Edit draft</button>:
          x.status==="Published"?<button onClick={()=>run("withdraw",identity)}><EyeOff size={16}/>Withdraw</button>:
          x.status==="Approved"&&(!x.naira||data.checkout)?<button onClick={()=>run("publish",identity)}><Send size={16}/>{data.publicCatalog?"Publish to marketplace":"Publish to private group"}</button>:null
        ):review&&data.active?<><button onClick={()=>run("approve",identity)}><Check size={16}/>{data.publicCatalog?"Approve & publish":"Approve"}</button>
          <button onClick={()=>run("reject",identity)}><X size={16}/>Reject</button></>:
          data.reviewer&&(tab==="Published"||(!view&&!studio&&!review))?<button onClick={()=>{if(window.confirm("Block new downloads of this PDF?"))void run("block",identity);}}><Ban size={16}/>Block access</button>:null;
        return <article key={x.id}><ResourceCover cover={x.cover} title={x.title} kind={x.kind}/><div className={styles.cardTop}><small>{x.kind} · PDF {x.status&&"· "+x.status}</small>
          {(actions||libraryAction)&&<CardActionMenu label={"Actions for "+x.title}>{libraryAction}{actions}</CardActionMenu>}</div><h2>{x.title}</h2>
          {learner?<p>By {x.instructorName || "Growvelt instructor"}</p>:<p>{x.summary}</p>}
          <ResourcePrice price={amount(x.naira)} item={x} show={!!data.publicCatalog&&(x.published||x.status==="Published")}
            onLike={learner&&data.active&&x.owned&&!x.mine&&x.published&&!x.paymentState?()=>run("like",{id:x.id,liked:!x.liked}):undefined}/>
          {learner&&data.active&&data.publicCatalog&&x.owned&&!x.mine&&x.published&&!x.paymentState&&
            <div className={styles.stars} role="group" aria-label={"Rate "+x.title}>
              <span>{x.myRating?"Your rating":"Rate this resource"}</span>
              <div>{[1,2,3,4,5].map(n=><button type="button" key={n} aria-label={n===1?"1 star":n+" stars"}
                aria-pressed={x.myRating===n} onClick={()=>run("rate",{id:x.id,stars:n})}>
                <Star aria-hidden="true" size={19} fill={n<=(x.myRating||0)?"currentColor":"none"}/>
              </button>)}</div>
            </div>}
          {studio&&x.status==="Quarantined"&&<p>Waiting for a security scan. Your PDF stays private until it passes scanning, review and publication.</p>}
          {studio&&data.active&&(x.status==="Draft"||x.status==="Upload incomplete")&&<>
            {x.status==="Upload incomplete"&&<p>Choose the same PDF to finish your upload.</p>}
            <form onSubmit={e=>{
              e.preventDefault();const file=new FormData(e.currentTarget).get("pdf");
              if(!(file instanceof File)||file.size>10000000||!file.name.toLowerCase().endsWith(".pdf"))return setNotice("Choose a PDF up to 10 MB.");
              void run("submit",{...identity,consent:data.market?"market-v1":"pilot-v1"},file);
            }}>
              <label>PDF up to 10 MB<input type="file" name="pdf" required accept=".pdf,application/pdf"/></label>
              <label><input type="checkbox" required/> I have the rights to distribute this standalone PDF. It is separate from course files. {data.market==="live"?"I authorize automatic publication on approval. Growvelt receives 25% of each sale and I receive 75% before refunds.":""}</label>
              <button>Submit for review</button>
            </form></>}
          {review&&data.active&&<>{data.publicCatalog&&<p>Check the cover, title, PDF and price. Approval publishes this resource immediately.</p>}{button("review_file","Inspect scanned PDF")}</>}
          {learner&&<Link className="button button-primary" prefetch={false} href={"/dashboard/resources/"+x.id}>
            {viewLabel(x.kind)}
          </Link>}
        </article>;
      })}</div>
      {edit===undefined&&(view==="Studio"||view==="Review")&&!!data.sales?.length&&<details className={styles.sales}>
        <summary>{view==="Studio"?"Resource earnings":"Resource settlements"} · {data.market==="test"?"Test only":"NGN"}</summary>
        <div className={styles.cards}>{data.sales.map(s=><article key={s.id}>
          <small>{s.state} · {s.payout}</small><h2>{s.title}</h2>
          <p>Receipt · {s.id}</p>
          <strong>Instructor share · ₦{(s.earning/100).toLocaleString("en-NG")}</strong>
          {s.release&&s.payout==="On hold"&&<p>Held until {new Date(s.release).toLocaleDateString()}</p>}
          {view==="Review"&&<>
            <p>Paystack transaction · {s.transaction_id||"Awaiting verification"}</p>
            {s.charged>0&&<p>Charged · ₦{(s.charged/100).toFixed(2)}</p>}
            {s.transfer&&<p>Transfer reference · {s.transfer}</p>}
            {s.recipient&&<p>Verified recipient · {s.recipient}</p>}
            {s.state!=="paid"&&s.transfer&&<p role="alert">Stop payout and check for funds already sent.</p>}
            {s.payout==="Eligible"&&<button onClick={()=>{if(window.confirm("Reserve this sale for manual payout? No money will be sent."))void run("reserve",{id:s.id});}}>Reserve for manual payout</button>}
            {s.transfer&&<button onClick={()=>run("reconcile",{id:s.id})}>Check transfer</button>}
            {s.state==="paid"&&<button onClick={()=>{if(window.confirm("Pause downloads and unpaid earnings for review?"))void run("hold",{id:s.id});}}>Hold for review</button>}
            {s.state==="review"&&<form onSubmit={e=>{e.preventDefault();void run("reconcile",{id:s.id,refund:new FormData(e.currentTarget).get("refund")});}}>
              <label>Processed Paystack refund ID<input name="refund" required pattern="[0-9]+"/></label>
              <button>Verify full refund</button>
            </form>}
          </>}
        </article>)}</div>
      </details>}
    </fieldset>}
  </section>;
}
