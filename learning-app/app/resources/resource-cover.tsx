import Image from "next/image";
import { BookOpen, FileText, LayoutTemplate, NotebookPen, ScrollText } from "lucide-react";
import styles from "./resources.module.css";

const formats = {
  Ebook: BookOpen, Worksheet: NotebookPen, Template: LayoutTemplate, Guide: ScrollText,
};
export function ResourceCover({title,kind,cover}:{title:string;kind:string;cover?:string}) {
  const Icon=Object.hasOwn(formats,kind)?formats[kind as keyof typeof formats]:FileText;
  const tone=Array.from(title).reduce((n,c)=>n+c.charCodeAt(0),0)%5;
  return <div className={styles.cover} data-tone={tone} aria-hidden="true">
    {cover?<Image unoptimized src={"data:image/jpeg;base64,"+cover} alt="" width={132} height={176} style={{boxShadow:"0 6px 15px #18113340",borderRadius:4}}/>:<div className={styles.book}>
      <Icon size={21} strokeWidth={1.6}/>
      <div>{title}</div>
      <footer>{kind}</footer>
    </div>}
  </div>;
}
