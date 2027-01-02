"use client";

import { createContext, useContext } from "react";
import Image from "next/image";
import Link from "@/app/components/learning-link";
import { careersAbsoluteUrl } from "@/app/lib/site-urls.mjs";
import { ArrowUpRight, BookOpen } from "lucide-react";
import type { Locale } from "@/app/lib/i18n";
import styles from "./discovery.module.css";

export const HomeAccess = createContext<{name:string | null; resources:boolean}>({name:null,resources:false});

const labels = {
  en: ["Welcome back","Explore Growvelt","Hire talent and explore jobs","Team Training","Learn with your team","Ebooks & Resources","Browse the library","Your courses","Go to My Courses","Continue learning","Resume course","Open your course library"],
  fr: ["Bon retour","Explorer Growvelt","Recrutez et recherchez des emplois","Formation en équipe","Apprenez en équipe","Ebooks et ressources","Parcourir la bibliothèque","Vos cours","Voir mes cours","Continuer à apprendre","Reprendre le cours","Ouvrir votre bibliothèque de cours"],
  es: ["Hola","Explora Growvelt","Contrata talento y explora empleos","Formación en equipo","Aprende con tu equipo","Libros y recursos","Explora la biblioteca","Tus cursos","Ir a Mis cursos","Continúa aprendiendo","Retomar el curso","Abre tu biblioteca de cursos"],
};

export function DashboardDiscovery({locale,course}:{locale:Locale; course?:{href:string;title:string;progressPercent:number}}) {
  const {name,resources} = useContext(HomeAccess);
  const first = name?.trim().split(/\s+/)[0];
  const [welcome,heading,jobs,team,training,books,library,yours,all,learning,resume,open] = labels[locale];
  const cards = [
    {title:"Growvelt Careers", text:jobs, image:"home-hiring-corporate-woman",href:careersAbsoluteUrl("/"),external:true},
    {title:team, text:training, image:"team-workshop",href:"/dashboard/company"},
    ...(resources ? [{title:books,text:library,image:"catalog-library",href:"/dashboard/resources"}] : []),
  ];
  return <section className={styles.discovery}>
    {first && !first.includes("@") && <p className="eyebrow">{welcome}, {first}</p>}
    <h2>{heading}</h2>
    <div className={styles.cards}>
      {cards.map(card=>{
        const content = <>
          <Image src={`/images/${card.image}.webp`} alt="" width={640} height={300} sizes="(max-width:800px) 100vw, 35vw" />
          <div><strong>{card.title}</strong><span>{card.text}</span><ArrowUpRight aria-hidden size={18}/></div>
        </>;
        return "external" in card ? <a key={card.href} href={card.href} target="_blank" rel="noreferrer">{content}</a> :
          <Link key={card.href} href={card.href}>{content}</Link>;
      })}
    </div>
    <Link className={styles.library} href={course ? course.href : "/dashboard/my-learning"}>
      <BookOpen aria-hidden size={26}/>
      <div><strong>{course ? learning : yours}</strong><span>{course ? course.title+" · "+course.progressPercent+"%" : open}</span></div>
      <b>{course ? resume : all} →</b>
    </Link>
  </section>;
}
