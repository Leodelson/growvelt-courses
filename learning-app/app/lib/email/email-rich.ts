export type EmailOp = {insert:string | {image:string}; attributes?:Record<string,unknown>};

const escape = (s:string) => s.replace(/[&<>"'{}]/g,c=>"&#"+c.charCodeAt(0)+";");
export function mediaUrl(value:unknown) {
  if (typeof value !== "string" || value.length > 1000) return null;
  try {
    const url = new URL(value);
    return url.protocol==="https:" && !url.username && !url.password && !url.port &&
      ["growvelt.com","www.growvelt.com","learn.growvelt.com","www.learn.growvelt.com","jobs.growvelt.com"].includes(url.hostname) ? url.href : null;
  } catch { return null; }
}

export function renderRich(ops:EmailOp[]) {
  if (!Array.isArray(ops) || ops.length>600 || JSON.stringify(ops).length>18000) throw Error("Reduce the amount of formatting in this email.");
  let html="",line="",text="",number=0;
  const formats=new Set(["font","size","header","bold","italic","underline","strike","color","background","script","list","indent","align","blockquote","code-block","link"]);
  for (const op of ops) {
    if (!op || Object.keys(op).some(key=>key!=="insert" && key!=="attributes") ||
      Object.entries(op.attributes??{}).some(([key,value])=>!formats.has(key) || !["string","number","boolean"].includes(typeof value))) {
      throw Error("Remove unsupported formatting from the message.");
    }
    const a=op.attributes ?? {};
    if (typeof op.insert !== "string") {
      const url=mediaUrl(op.insert?.image);
      if (!url || Object.keys(op.insert).length!==1) throw Error("Use an HTTPS Growvelt image link.");
      line+='<img alt="" style="display:block;max-width:100%;height:auto" src="'+escape(url)+'">';
      continue;
    }
    text+=op.insert;
    const link=mediaUrl(a.link);
    if (a.link && !link) throw Error("Use HTTPS Growvelt links in your email.");
    const inline:string[]=[];
    for (const key of ["color","background"]) {
      const value=a[key];
      if (typeof value==="string" && /^#[0-9a-f]{6}$/i.test(value)) inline.push(key+":"+value);
    }
    if (a.font==="serif" || a.font==="monospace") inline.push("font-family:"+a.font);
    if (a.size==="small" || a.size==="large" || a.size==="huge") inline.push("font-size:"+({small:13,large:22,huge:30}[a.size])+"px");
    const parts=op.insert.split("\n");
    for (const [i,part] of parts.entries()) {
      if (i) {
        const block=["margin:0","line-height:1.6","overflow-wrap:anywhere"];
        if (a.align==="center" || a.align==="right" || a.align==="justify") block.push("text-align:"+a.align);
        if (typeof a.indent==="number" && Number.isInteger(a.indent)) block.push("padding-left:"+Math.min(8,Math.max(0,a.indent))*16+"px");
        if (a.blockquote) block.push("border-left:3px solid #bb91ea","padding-left:14px");
        if (a["code-block"]) block.push("font-family:monospace","white-space:pre-wrap");
        const tag=a.header===1?"h2":a.header===2?"h3":a.header===3?"h4":"p";
        number=a.list==="ordered"?number+1:0;
        html+="<"+tag+' style="'+block.join(";")+'">'+(number?number+". ":a.list==="bullet"?"• ":"")+(line||"<br>")+"</"+tag+">";
        line="";
      }
      if (!part) continue;
      let value=escape(part);
      if (inline.length) value='<span style="'+inline.join(";")+'">'+value+"</span>";
      if (a.bold) value="<strong>"+value+"</strong>";
      if (a.italic) value="<em>"+value+"</em>";
      if (a.underline) value="<u>"+value+"</u>";
      if (a.strike) value="<s>"+value+"</s>";
      if (a.script==="sub" || a.script==="super") value=a.script==="sub"?"<sub>"+value+"</sub>":"<sup>"+value+"</sup>";
      if (link) value='<a style="color:#d7b7ff" href="'+escape(link)+'">'+value+"</a>";
      line+=value;
    }
    if (html.length+line.length>75000) throw Error("Reduce the amount of formatting in this email.");
  }
  return {text:text.trim(),html:html+line};
}
