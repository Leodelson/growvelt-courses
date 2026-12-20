"use client";

import { LiveSession } from "@/app/components/learning/live-session";
import { useId, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronDown, Search } from "lucide-react";
import { CourseQuestionBoard } from "./course-question-board";
import styles from "./course-question-board.module.css";

type Course = { id: number; title: string };
const copy = {
  en: ["Choose a course", "Search by course title", "No matching courses"],
  fr: ["Choisir un cours", "Rechercher par titre", "Aucun cours correspondant"],
  es: ["Elegir un curso", "Buscar por título", "No se encontraron cursos"],
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function CourseQuestionsInbox({courses, locale, role}: {
  courses: Course[];
  locale: "en" | "fr" | "es";
  role: "learner" | "instructor";
}) {
  const courseId = useSearchParams().get("course");
  const selected = courses.find(course => String(course.id) === courseId) ?? courses[0];
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  const open = query !== null;
  const matches = useMemo(() => {
    if (!query?.trim()) return courses;
    const words = normalize(query.trim()).split(/\s+/);
    return courses.filter(course => {
      const title = normalize(course.title);
      return words.every(word => title.includes(word));
    });
  }, [courses, query]);
  if (!selected) return null;
  const [label, placeholder, empty] = copy[locale];
  function search(value: string) {
    setQuery(value);
    setActive(0);
    if (list.current) list.current.scrollTop = 0;
  }
  function choose(course: Course) {
    const url = new URL(window.location.href);
    url.searchParams.set("course", String(course.id));
    window.history.replaceState(null, "", url);
    setQuery(null);
  }

  return <div className={styles.inbox}>
    <div className={styles.coursePicker}>
      <label htmlFor={listId + "-input"}>{label}</label>
      <div className={styles.pickerField}>
        <input id={listId + "-input"} role="combobox" autoComplete="off" aria-autocomplete="list"
          aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-activedescendant={open && matches[active] ? listId + "-" + active : undefined}
          value={query ?? selected.title} placeholder={placeholder}
          onClick={() => { if (!open) search(""); }}
          onFocus={() => search("")} onBlur={() => setQuery(null)}
          onChange={event => search(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") { setQuery(null); event.currentTarget.blur(); }
            if (event.key === "Enter" && open) {
              event.preventDefault();
              if (matches[active]) { choose(matches[active]); event.currentTarget.blur(); }
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              if (!open) return search("");
              if (!matches.length) return;
              const next = (active + (event.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
              setActive(next);
              list.current?.children[next]?.scrollIntoView({block:"nearest"});
            }
          }} />
        {open ? <Search size={18} aria-hidden="true"/> : <ChevronDown size={18} aria-hidden="true"/>}
        {open && <ul ref={list} id={listId} role="listbox" aria-label={label} className={styles.pickerOptions}>
          {!matches.length && <li role="option" aria-disabled="true" aria-selected="false">{empty}</li>}
          {matches.map((course, index) => <li role="option" key={course.id} id={listId + "-" + index}
            aria-selected={course.id === selected.id} data-active={index === active}
            onMouseDown={event => event.preventDefault()} onClick={() => choose(course)}>
            {course.title}{course.id === selected.id && <Check size={18} aria-hidden="true"/>}
          </li>)}
        </ul>}
      </div>
    </div>
    <LiveSession key={`live-${selected.id}`} courseId={selected.id} courseTitle={selected.title} instructor={role === "instructor"} locale={locale} />
    <CourseQuestionBoard key={selected.id} courseId={selected.id} courseTitle={selected.title} locale={locale} role={role} embedded />
  </div>;
}
