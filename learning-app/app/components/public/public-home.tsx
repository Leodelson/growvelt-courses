"use client";

import { CourseCurrency } from "@/app/components/learning/course-price";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ArrowDown, ArrowUpRight, BookOpen, CircleCheck, Play } from "lucide-react";
import { PublicHeader } from "@/app/components/public-header";
import FooterWrapper from "@/app/components/FooterWrapper";
import { PublishedCourseCard } from "@/app/components/published-course-card";
import { useLanguage } from "@/app/components/language-provider";
import { publicExperienceCopy } from "@/app/lib/public-experience-copy";
import { growveltOrganizationJsonLd } from "@/app/lib/seo";
import type { PublishedCourse } from "@/app/lib/catalog/published-courses";
import { HomeHiring, HomePartnership, HomeSkillFinder, HomeStudyRoutine } from "./home-discovery-sections";
import styles from "./public-experience.module.css";
import { HomeMotionReel } from "./home-motion-reel";
import { LearningGoogleOneTap } from "@/app/components/auth/learning-google-one-tap";
import { LearningPathExplorer } from "@/app/components/learning-path-explorer";

import { courseCategories } from "@/app/lib/instructor/course-options";
const videoIds = ["b_hmIZRnD1Q", "cFJt2gytwjY", "Xac1qNAcKHc"];

export function PublicHome({ courses }: { courses: PublishedCourse[] }) {
  const { locale, t } = useLanguage();
  const [questionTitle, questionBody, join] = {
    en: ["Stuck on a lesson? Ask your instructor.", "After you enroll, use Course Questions to message your instructor one-on-one. When they host a live group session, you can join by video, ask follow-up questions and get feedback on your work.", "Create an account"],
    fr: ["Une leçon vous pose problème ?", "Une fois inscrit au cours, échangez en privé avec votre formateur dans les questions du cours. Lorsqu’il organise une session de groupe en direct, rejoignez-le en vidéo pour poser vos questions et obtenir des conseils sur votre travail.", "Créer un compte"],
    es: ["¿Tienes dudas sobre una lección?", "Una vez inscrito, habla en privado con tu instructor en las preguntas del curso. Cuando organice una sesión grupal en vivo, podrás unirte por vídeo, hacer más preguntas y recibir comentarios sobre tu trabajo.", "Crear una cuenta"],
  }[locale];
  const copy = publicExperienceCopy[locale];
  const books = {
    en: ["Ebooks and resources","Turn your expertise into an ebook","Approved instructors in our pilot can sell original PDF guides, ebooks and worksheets on Growvelt. Find a resource for your next project or learn how to become an instructor.","Browse resources","Become an instructor"],
    fr: ["Livres numériques et ressources","Partagez votre expertise dans un livre numérique","Les formateurs agréés du programme pilote peuvent vendre leurs guides, livres et fiches PDF sur Growvelt.","Voir les ressources","Devenir formateur"],
    es: ["Libros y recursos","Convierte tu experiencia en un libro digital","Los instructores aprobados del programa piloto pueden vender guías, libros y hojas de trabajo en PDF en Growvelt.","Explorar recursos","Ser instructor"],
  }[locale];
  const home = copy.home;
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ before: false, after: false });
  const labels = {
    en: ["Explore courses", "Previous courses", "Next courses"],
    fr: ["Explorer les cours", "Cours précédents", "Cours suivants"],
    es: ["Explorar cursos", "Cursos anteriores", "Cursos siguientes"],
  }[locale];

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const update = () => setEdges({
      before: el.scrollLeft > 1,
      after: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update);
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [courses]);

  function slide(direction: number) {
    const el = rail.current;
    if (!el) return;
    const step = (el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth) + parseFloat(getComputedStyle(el).columnGap);
    el.scrollBy({ left: direction * step });
  }

  const questions = [
    { title: t("home.faqOneQuestion"), copy: t("home.faqOneAnswer") },
    { title: t("home.faqTwoQuestion"), copy: t("home.faqTwoAnswer") },
    { title: t("home.faqThreeQuestion"), copy: t("home.faqThreeAnswer") },
    { title: t("home.faqFourQuestion"), copy: t("home.faqFourAnswer") },
    { title: t("home.faqFiveQuestion"), copy: t("home.faqFiveAnswer") },
  ];

  return <div className={styles.publicPage}>
    <PublicHeader />
    <LearningGoogleOneTap />
    <main id="public-main" className={styles.homeMain}>
      <HomeMotionReel />

      <section className={`${styles.wrap} ${styles.hero}`} aria-labelledby="home-title">
        <div className={styles.heroCopy}>

          <h1 id="home-title">{home.title}<span>{home.accent}</span></h1>
          <p className={styles.lede}>{home.intro}</p>
          <div className={styles.heroActions}><Link className={styles.primary} href="#subjects">{home.action}<ArrowUpRight aria-hidden="true" size={19} /></Link><Link className={styles.quiet} href="#how-it-works">{home.how}<ArrowDown aria-hidden="true" size={16} /></Link></div>
          <ul className={styles.promises}>{home.promises.map((promise) => <li key={promise}><CircleCheck aria-hidden="true" size={16} />{promise}</li>)}</ul>
        </div>
        <figure className={styles.heroVisual}>
          <div className={styles.heroPhoto}><Image src="/images/learning-woman-with-laptop.jpg" alt={home.imageAlt} fill loading="lazy" sizes="(max-width: 780px) 100vw, 45vw" /></div>
          <div className={styles.photoAccent} aria-hidden="true" />
          <figcaption><span>{home.imageKicker}</span><strong>{home.imageTitle}</strong></figcaption>
          <div className={styles.heroStamp} aria-hidden="true"><BookOpen size={26} /><span>Growvelt<br />Growvelt</span></div>
        </figure>
      </section>

      <div className={styles.wrap}><LearningPathExplorer /></div>

      <section id="subjects" className={`${styles.wrap} ${styles.section}`} aria-labelledby="subjects-title">
        <header className={styles.sectionHeading}><div><h2 id="subjects-title">{home.subjectsTitle}</h2></div></header>
        <div className={styles.photoGrid}>
          {courseCategories.map((category) => (
            <Link key={category} className={styles.photoTile} href={`/learn?category=${encodeURIComponent(category)}`}>
              <Image src={`/images/subjects/${category.toLowerCase().replaceAll(" ", "-")}.webp`} alt="" fill sizes="(max-width: 600px) 95vw, (max-width: 950px) 48vw, 430px" />
              <ArrowUpRight aria-hidden="true" size={36} />
              <h3>{copy.subjects.find((item) => item.category === category)?.title ?? category}</h3>
            </Link>
          ))}
        </div>
      </section>

      <section className={`${styles.wrap} ${styles.hero}`} aria-labelledby="books-title">
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.eyebrow}><BookOpen aria-hidden="true" size={18}/>{books[0]}</p>
            <h2 id="books-title">{books[1]}</h2>
            <p className={styles.lede}>{books[2]}</p>
            <div className={styles.heroActions}>
              <Link className={styles.primary} href="/resources" prefetch={false}>{books[3]}</Link>
              <Link className={styles.quiet} href="/teach">{books[4]}<ArrowUpRight aria-hidden="true" size={18}/></Link>
            </div>
          </div>
        </div>
        <Image src="/images/resource-author.webp" width={1080} height={720} alt="" unoptimized style={{width:"100%",height:"auto",borderRadius:24}}/>
      </section>

      {courses.length > 0 && <section className={`${styles.wrap} ${styles.section} ${styles.courseShelf}`} aria-labelledby="home-courses-title">
        <header className={styles.sectionHeading}>
          <h2 id="home-courses-title">{labels[0]}</h2>
          <Link href="/learn" className={styles.quiet}>{home.allCourses}<ArrowUpRight aria-hidden="true" size={18} /></Link>
          <CourseCurrency className={styles.shelfCurrency} />
          {(edges.before || edges.after) && (
            <div className={styles.railActions}>
              <button type="button" aria-label={labels[1]} disabled={!edges.before} onClick={() => slide(-1)}><ChevronLeft /></button>
              <button type="button" aria-label={labels[2]} disabled={!edges.after} onClick={() => slide(1)}><ChevronRight /></button>
            </div>
          )}
        </header>
        <div ref={rail} className={styles.courseRail}>{courses.map((course, index) => <PublishedCourseCard course={course} index={index} key={course.id} />)}</div>
      </section>}

      <HomeSkillFinder />

      <section className={styles.wrap + " " + styles.questionsFeature} aria-labelledby="questions-feature">
        <Image src="/images/course-questions.webp" width={1080} height={720} sizes="(max-width: 740px) 100vw, 48vw" alt="" />
        <div><h2 id="questions-feature">{questionTitle}</h2><p>{questionBody}</p>
          <Link className={styles.primary} href="/sign-up">{join}<ArrowUpRight aria-hidden="true" size={18}/></Link>
        </div>
      </section>

      <section id="how-it-works" className={`${styles.wrap} ${styles.journey}`} aria-labelledby="journey-title">
        <div><h2 id="journey-title">{home.journeyTitle}</h2><p>{home.journeyCopy}</p></div>
        <ol>{home.journey.map((step, index) => <li key={step.title}><span>0{index + 1}</span><div><h3>{step.title}</h3><p>{step.copy}</p></div></li>)}</ol>
      </section>

      <HomeStudyRoutine />

      <section className={`${styles.wrap} ${styles.section}`} aria-labelledby="paths-title">
        <header className={styles.sectionHeading}><div><h2 id="paths-title">{home.pathsTitle}</h2></div></header>
        <div className={styles.pathGrid}>
          <article className={styles.path}><div className={styles.pathPhoto}><Image src="/images/teaching-practical-expertise.jpg" alt="" fill sizes="(max-width: 700px) 100vw, 45vw" /></div><div className={styles.pathCopy}><h3>{home.teacherTitle}</h3><p>{home.teacherCopy}</p><Link className={styles.quiet} href="/teach">{home.teacherAction}<ArrowUpRight aria-hidden="true" size={18} /></Link></div></article>
          <article className={styles.path}><div className={styles.pathPhoto}><Image src="/images/company%20learning.png" alt="A diverse team learning together in a bright office." fill sizes="(max-width: 700px) 100vw, 45vw" /></div><div className={styles.pathCopy}><h3>{home.teamsTitle}</h3><p>{home.teamsCopy}</p><Link className={styles.quiet} href="/company-learning">{home.teamsAction}<ArrowUpRight aria-hidden="true" size={18} /></Link></div></article>
        </div>
      </section>

      <HomeHiring />
      <HomePartnership />

      <section className={`${styles.wrap} ${styles.guides}`} aria-labelledby="guides-title"><details><summary id="guides-title"><Play aria-hidden="true" size={20} />{home.guidesTitle}<span aria-hidden="true">+</span></summary><div className={styles.guideGrid}>{home.guides.map((title, index) => <a href={`https://www.youtube.com/watch?v=${videoIds[index]}`} key={title} target="_blank" rel="noreferrer"><Play aria-hidden="true" size={18} /><span>{title}</span><ArrowUpRight aria-hidden="true" size={16} /><span className="sr-only"> on YouTube in a new tab</span></a>)}</div></details></section>

      <section className={`${styles.wrap} ${styles.section} ${styles.faq}`} aria-labelledby="home-faq-title"><header><h2 id="home-faq-title">{home.faqTitle}</h2><Link className={styles.quiet} href="/frequently-asked-questions">{home.faqLink}<ArrowUpRight aria-hidden="true" size={17} /></Link></header><div>{questions.map((question) => <details key={question.title}><summary>{question.title}<span aria-hidden="true">+</span></summary><p>{question.copy}</p></details>)}</div></section>
    </main>
    <FooterWrapper />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(growveltOrganizationJsonLd) }} />
  </div>;
}
