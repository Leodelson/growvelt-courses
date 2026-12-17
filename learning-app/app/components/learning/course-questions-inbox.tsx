"use client";

import { useState } from "react";
import { CourseQuestionBoard } from "./course-question-board";
import styles from "./course-question-board.module.css";

type Course = { id: number; title: string };
export function CourseQuestionsInbox({courses, locale, role}: {
  courses: Course[];
  locale: "en" | "fr" | "es";
  role: "learner" | "instructor";
}) {
  const [courseId, setCourseId] = useState(courses[0]?.id);
  const selected = courses.find(course => course.id === courseId) ?? courses[0];
  if (!selected) return null;
  const label = {en:"Choose a course",fr:"Choisir un cours",es:"Elegir un curso"}[locale];
  return <div className={styles.inbox}>
    <label className={styles.coursePicker}>{label}
      <select value={selected.id} onChange={event => setCourseId(Number(event.target.value))}>
        {courses.map(course => <option key={course.id} value={course.id}>{course.title}</option>)}
      </select>
    </label>
    <CourseQuestionBoard key={selected.id} courseId={selected.id} courseTitle={selected.title} locale={locale} role={role} embedded />
  </div>;
}
