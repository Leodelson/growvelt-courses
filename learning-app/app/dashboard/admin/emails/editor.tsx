"use client";

import { useEffect, useRef, useState } from "react";
import type Quill from "quill";
import { mediaUrl, type EmailOp } from "@/app/lib/email/email-rich";
import { renderEmailMarkdown } from "@/app/lib/email/email-markdown";
import "quill/dist/quill.snow.css";
import styles from "./workspace.module.css";

type Props = {message:string; rich?:EmailOp[]; disabled:boolean; change:(message:string,rich?:EmailOp[])=>void};

export function EmailEditor(props:Props) {
  const host=useRef<HTMLDivElement>(null);
  const editor=useRef<Quill|null>(null);
  const latest=useRef(props);
  const previous=useRef("");
  const [failed,setFailed]=useState(false);
  const [warning,setWarning]=useState("");
  useEffect(()=>{
    latest.current=props;
    const q=editor.current;
    if (!q) return;
    q.enable(!props.disabled);
    if (previous.current!==JSON.stringify([props.message,props.rich])) {
      restore(q,props);
      previous.current=JSON.stringify([props.message,props.rich]);
    }
  },[props]);

  useEffect(()=>{
    const container=host.current!;
    let cancelled=false;
    import("quill").then(({default:Editor,Delta})=>{
      if (cancelled) return;
      const root=document.createElement("div");
      container.replaceChildren(root);
      function insert(kind:"link"|"image"|"video") {
        const range=q.getSelection(true);
        if (!range) return;
        const raw=window.prompt("Enter an HTTPS Growvelt "+kind+" URL");
        if (raw===null) return;
        const url=mediaUrl(raw);
        if (!url) {setWarning("Use a secure Growvelt link.");return;}
        setWarning("");
        if (kind==="image") q.insertEmbed(range.index,"image",url,"user");
        else if (range.length) q.formatText(range.index,range.length,"link",url,"user");
        else q.insertText(range.index,kind==="video"?"Watch video":url,{link:url},"user");
      }
      const q=new Editor(root,{theme:"snow",placeholder:"Write your email message…",
        formats:["font","size","header","bold","italic","underline","strike","color","background","script","list","indent","align","blockquote","code-block","link","image"],
        modules:{toolbar:{container:[
          [{font:[false,"serif","monospace"]},{size:["small",false,"large","huge"]},{header:[1,2,3,false]}],
          ["bold","italic","underline","strike"],[{color:[]},{background:[]}],[{script:"sub"},{script:"super"}],
          [{list:"ordered"},{list:"bullet"},{indent:"-1"},{indent:"+1"}],[{align:[]}],["blockquote","code-block"],["link","image","video","clean"]
        ],handlers:{image:()=>insert("image"),video:()=>insert("video"),link:(on:boolean)=>on?insert("link"):q.format("link",false,"user")}},
        uploader:{handler:()=>setWarning("Use the image button to insert a hosted Growvelt image.")},
        clipboard:{matchers:[["IMG",()=>new Delta()],["IFRAME",()=>new Delta()]]}}});
      editor.current=q;
      q.root.id="learning-email-body";
      q.root.setAttribute("role","textbox");
      q.root.setAttribute("aria-label","Message");
      q.root.setAttribute("aria-multiline","true");
      container.querySelectorAll("button").forEach(b=>{
        b.type="button";
        const name=b.className.split(" ")[0].replace("ql-","")+(b.value?" "+b.value:"");
        b.title=name==="video"?"Insert video link":name;
        b.setAttribute("aria-label",b.title);
      });
      restore(q,latest.current);
      previous.current=JSON.stringify([latest.current.message,latest.current.rich]);
      q.enable(!latest.current.disabled);
      q.on("text-change",()=>{
        const rich=q.getContents().ops as EmailOp[];
        const message=q.getText().slice(0,-1);
        previous.current=JSON.stringify([message,rich]);
        latest.current.change(message,rich);
      });
    }).catch(()=>{if (!cancelled) setFailed(true);});
    return ()=>{cancelled=true;editor.current=null;container.replaceChildren();};
  },[]);
  return <>
    <div className={styles.rich} ref={host}/>
    {failed && <p role="alert" className={styles.error}>The editor could not load. Reload to continue with your saved draft.</p>}
    {warning && <p role="alert" className={styles.error}>{warning}</p>}
    <small>{props.message.length} / 4,000 characters · Use Growvelt links for images and videos. Videos appear as links.</small>
  </>;
}
function restore(q:Quill,props:Props) {
  if (props.rich) q.setContents(props.rich,"silent");
  else if (/\*\*|^[-] |_[^_\n]+_/m.test(props.message)) q.clipboard.dangerouslyPasteHTML(renderEmailMarkdown(props.message),"silent");
  else q.setText(props.message,"silent");
  q.history.clear();
}
