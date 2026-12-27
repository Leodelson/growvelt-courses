"use client";
import {useEffect,useState} from "react";
import styles from "./workspace.module.css";

type Item={id:string;title:string;summary:string;naira:number;kind:string;status:string;revision:number;
  owned:boolean;published:boolean;mine:boolean;pending?:string;receipt?:string;paymentState?:string};
type Listing={active:boolean;instructor:boolean;reviewer:boolean;checkout:boolean;catalogue:Item[];studio:Item[]};
const amount=(n:number)=>n?"₦"+n.toLocaleString("en-NG"):"Free";
async function send(action:string,fields:Record<string,unknown>={},file?:File){
  const res=await fetch("/dashboard/resources/actions",{method:"POST",cache:"no-store",headers:file?
    {"Content-Type":"application/pdf","X-Resource-Id":String(fields.id),"X-Resource-Revision":String(fields.revision),"X-Resource-Rights":"pilot-v1"}:
    {"Content-Type":"application/json"},body:file||JSON.stringify({action,...fields})});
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

export default function ResourceWorkspace(){
  const [data,setData]=useState<Listing>();
  const [tab,setTab]=useState("Explore");
  const [search,setSearch]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [edit,setEdit]=useState<Item|null>();
  useEffect(()=>{
    let active=true;
    send("list").then(async(value:Listing)=>{
      if(!active)return;
      const params=new URLSearchParams(location.search);
      const ref=params.get("reference")||params.get("trxref");
      const pending=value.catalogue.filter(x=>x.pending);
      const order=ref?pending.find(x=>"GR-"+x.pending===ref):pending.length===1?pending[0]:undefined;
      if(value.checkout&&order){
        try{
          await send("verify",{id:order.pending});
          value=await send("list");
          if(!active)return;
          setTab("My Resources");
          setNotice("Test payment verified.");
        }catch{
          if(active)setNotice("Payment not yet confirmed. Check the status before resuming checkout.");
        }
      }
      if(active)setData(value);
    }).catch(()=>{if(active)setNotice("Unable to load resources. Check your access or refresh.");});
    return ()=>{active=false;};
  },[]);
  async function run(action:string,fields:Record<string,unknown>={},file?:File){
    if(busy)return;
    setBusy(true);setNotice("");
    try{
      const result=await send(action,fields,file);
      if(result.url){window.location.assign(result.url);return;}
      if(result.downloaded){setNotice("Download started.");return;}
      setEdit(undefined);
      if(action==="verify"||action==="claim"){setTab("My Resources");setSearch("");}
      setNotice(result.sample?"Sample ready for independent review.":action==="submit"?"PDF quarantined. Independent review follows scanning.":action==="verify"?"Test payment verified.":"Saved.");
    }catch(error){setNotice(error instanceof Error?error.message:"Request failed.");}
    finally{
      try{setData(await send("list"));}catch{setData(undefined);setNotice("Refresh to check your current access.");}
      setBusy(false);
    }
  }
  const studio=tab==="Studio",review=tab==="Review";
  const list=data?(studio||review?data.studio.filter(x=>studio?x.mine:!x.mine&&x.status==="Review"):
    data.catalogue.filter(x=>tab==="Explore"?x.published||x.pending:x.owned)):[];
  const results=list.filter(x=>[x.title,x.kind,x.summary].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <section className={styles.shell}>
    <small>Growvelt · Private test</small><h1>Digital resources</h1>
    <p>Standalone PDFs. Your classroom files are still included with your courses. No live payments.</p>
    <p role="status">{notice||(!data?"Loading…":!data.active?"New purchases and uploads are paused.":"")}</p>
    {data&&<fieldset disabled={busy}>
      <nav>{["Explore","My Resources",...(data.instructor?["Studio"]:[]),...(data.reviewer?["Review"]:[])].map(t=>
        <button key={t} aria-pressed={t===tab} onClick={()=>{setTab(t);setSearch("");setEdit(undefined);setNotice("");}}>{t}</button>)}</nav>
      <input type="search" aria-label="Search resources" placeholder="Search resources" value={search} onChange={e=>setSearch(e.target.value)}/>
      {studio&&!data.checkout&&<p>Only free resources can be published. To try the full review process, save the <a href="/dashboard/resources/sample" download>sample worksheet</a> and upload it unchanged. Other PDFs wait for a manual scan.</p>}
      {studio&&data.active&&edit===undefined&&<button onClick={()=>setEdit(null)}>New resource</button>}
      {studio&&edit!==undefined&&<form key={edit?.id||"new"} onSubmit={e=>{
        e.preventDefault();const fields=Object.fromEntries(new FormData(e.currentTarget));
        void run("save",{...fields,id:edit?.id,revision:edit?.revision,naira:Number(fields.naira)});
      }}>
        <label>Title<input name="title" defaultValue={edit?.title} required maxLength={120}/></label>
        <label>Description<textarea name="summary" defaultValue={edit?.summary} required maxLength={800}/></label>
        <label>Format<select name="kind" defaultValue={edit?.kind}>{["Worksheet","Ebook","Template","Guide","Study notes"].map(k=><option key={k}>{k}</option>)}</select></label>
        <label>Price in naira · 0 for free<input name="naira" type="number" required min="0" max="1000000" defaultValue={edit?.naira??0}/></label>
        <button>Save draft</button><button type="button" onClick={()=>setEdit(undefined)}>Cancel</button>
      </form>}
      {!results.length&&<p>No resources to show here yet.</p>}
      <div className={styles.cards}>{results.map(x=>{
        const identity={id:x.id,revision:x.revision};
        const button=(op:string,label:string)=><button onClick={()=>run(op,identity)}>{label}</button>;
        return <article key={x.id}><small>{x.kind} · PDF {x.status&&"· "+x.status}</small><h2>{x.title}</h2>
          <p>{x.summary}</p><strong>{amount(x.naira)}</strong>
          {studio&&data.active&&(x.status==="Draft"||x.status==="Upload incomplete")&&<>
            {x.status==="Draft"?<button onClick={()=>setEdit(x)}>Edit draft</button>:<p>Choose the same PDF to finish your upload.</p>}
            <form onSubmit={e=>{
              e.preventDefault();const file=new FormData(e.currentTarget).get("pdf");
              if(!(file instanceof File)||file.size>10000000||!file.name.toLowerCase().endsWith(".pdf"))return setNotice("Choose a PDF up to 10 MB.");
              void run("submit",identity,file);
            }}>
              <label>PDF up to 10 MB<input type="file" name="pdf" required accept=".pdf,application/pdf"/></label>
              <label><input type="checkbox" required/> I have the rights to distribute this standalone PDF. It is separate from course files.</label>
              <button>Submit for review</button>
            </form></>}
          {studio&&data.active&&x.status==="Approved"&&(!x.naira||data.checkout)&&button("publish","Publish to private group")}
          {studio&&data.active&&x.status==="Published"&&button("withdraw","Withdraw")}
          {review&&data.active&&<>{button("review_file","Inspect scanned PDF")}{button("approve","Approve")}{button("reject","Reject")}</>}
          {!studio&&!review&&<>
            {x.paymentState?<p>{x.paymentState}</p>:x.owned?<>{button("download","Download PDF")}{x.receipt&&<p>Test receipt · {x.receipt}</p>}</>:
             x.pending?<><button disabled={!data.checkout} onClick={()=>run("verify",{id:x.pending})}>Verify test payment</button>
             {data.active&&x.published&&data.checkout&&<button onClick={()=>run("resume",{id:x.pending})}>Resume test checkout</button>}</>:
             !data.active||x.mine?null:!x.naira?button("claim","Add to My Resources"):data.checkout?button("start","Test checkout"):<p>Checkout unavailable</p>}
            {!x.owned&&x.naira>0&&data.checkout&&<p>Paystack may add a processing fee. Review the total before confirming.</p>}
            {data.reviewer&&<button onClick={()=>{if(window.confirm("Block new downloads of this PDF?"))void run("block",identity);}}>Block access</button>}
          </>}
        </article>;
      })}</div>
    </fieldset>}
  </section>;
}
