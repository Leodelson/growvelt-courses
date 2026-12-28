import Link from "next/link";
import { BackLabel } from "@/app/components/back-label";
import type { ReactNode } from "react";
import { FileText, Download, BookOpen } from "lucide-react";
import course from "@/app/components/course-detail.module.css";
import { ResourceCover } from "./resource-cover";
import { ResourcePrice, type Feedback } from "./resource-price";
import css from "./resources.module.css";

export type Resource = Feedback & {
  id:string; title:string; summary:string; kind:string; naira:number;
  cover?:string; instructorName?:string|null;
};

export function viewLabel(kind:string) {
  return "View " + kind.toLowerCase();
}

export function ResourceDetail({item,back,children}:{item:Resource;back:string;children:ReactNode}) {
  return <section className={`published-course-page section-shell ${course.page} ${css.detail}`}>
    <Link className={course.back} href={back}><BackLabel>Back to Ebooks & Resources</BackLabel></Link>
    <header className={course.hero}>
      <div className={course.heroCopy}>
        <p className="eyebrow">{item.kind} · PDF</p>
        <h1>{item.title}</h1>
        <p className={course.byline}>By <strong>{item.instructorName || "Growvelt instructor"}</strong></p>
        <ResourcePrice item={item} show price={item.naira?"₦"+item.naira.toLocaleString("en-NG"):"Free"}/>
      </div>
      <ResourceCover {...item}/>
    </header>
    <div className={course.facts}>
      <div><BookOpen aria-hidden/><span><strong>{item.kind}</strong>Resource type</span></div>
      <div><FileText aria-hidden/><span><strong>PDF</strong>File format</span></div>
      <div><Download aria-hidden/><span><strong>My Resources</strong>Download location</span></div>
    </div>
    <div className={`published-course-layout ${css.accessLayout}`}>
      <article className="published-course-content">
        <section><p className="eyebrow">Resource overview</p><h2>About this resource</h2>
          <p className="published-course-description">{item.summary}</p></section>
      </article>
      <aside className="published-course-aside" aria-label="Resource access">
        <h2>Get access</h2>
        {children}
      </aside>
    </div>
  </section>;
}
