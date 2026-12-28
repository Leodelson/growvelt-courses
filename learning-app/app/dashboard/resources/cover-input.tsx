"use client";
import { useState } from "react";
import Image from "next/image";
import { validCover } from "@/app/lib/resources/cover";

// Canvas encoders can add color profiles and other application segments.
function withoutMetadata(base64:string){
  const raw=atob(base64);
  let clean=raw.slice(0,2);
  for(let i=2;i+4<raw.length;){
    const marker=raw.charCodeAt(i+1);
    if(marker===218)return btoa(clean+raw.slice(i));
    const end=i+2+raw.charCodeAt(i+2)*256+raw.charCodeAt(i+3);
    if(marker<224||marker>239)clean+=raw.slice(i,end);
    i=end;
  }
  throw Error();
}

async function thumbnail(file:File){
  if(!["image/png","image/jpeg"].includes(file.type)||file.size>5000000)throw Error();
  const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
  if(!(bytes[0]===255&&bytes[1]===216||bytes[0]===137&&bytes[1]===80))throw Error();
  const img=await createImageBitmap(file);
  try{
    if(img.width*img.height>24000000)throw Error();
    const canvas=document.createElement("canvas");
    canvas.width=240;canvas.height=320;
    const ctx=canvas.getContext("2d");
    if(!ctx)throw Error();
    ctx.fillStyle="white";ctx.fillRect(0,0,240,320);
    const scale=Math.min(240/img.width,320/img.height);
    const w=img.width*scale,h=img.height*scale;
    ctx.drawImage(img,(240-w)/2,(320-h)/2,w,h);
    for(const quality of [0.86,0.7,0.5,0.32]){
      const result=withoutMetadata(canvas.toDataURL("image/jpeg",quality).split(",")[1]);
      if(validCover(result))return result;
    }
    throw Error();
  }finally{img.close();}
}

export function CoverInput({initial,onCancel}:{initial?:string;onCancel:()=>void}){
  const [cover,setCover]=useState(initial||"");
  const [pending,setPending]=useState(false);
  const [error,setError]=useState(false);
  return <div style={{gridColumn:"1 / -1",minWidth:0}}>
    <input type="hidden" name="cover" value={cover}/>
    <label>Catalog cover (optional)
      <input type="file" accept="image/jpeg,image/png" aria-describedby="cover-help" disabled={pending}
        onChange={async e=>{
          const file=e.currentTarget.files?.[0];
          if(!file)return;
          e.currentTarget.value="";
          setPending(true);setError(false);
          try{setCover(await thumbnail(file));}catch{setError(true);}finally{setPending(false);}
        }}/>
    </label>
    <small id="cover-help">Recommended size <strong>1,200 × 1,600 px</strong> (portrait, 3:4). JPG or PNG up to 5 MB. Leave blank for a Growvelt cover. Your PDF stays unchanged.</small>
    {pending&&<p role="status">Preparing cover…</p>}
    {error&&<p role="alert">Could not use that image. Try a smaller JPG or PNG, or continue with the current cover.</p>}
    {cover&&<div style={{display:"flex",gap:16,alignItems:"center",flexWrap:"wrap",marginTop:12}}>
      <Image src={"data:image/jpeg;base64,"+cover} width={90} height={120} alt="Catalog cover preview" unoptimized/>
      <button type="button" disabled={pending} onClick={()=>{setCover("");setError(false);}}>Remove cover</button>
    </div>}
    <div style={{marginTop:16}}>
      <button type="submit" disabled={pending}>Save draft</button>
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}
