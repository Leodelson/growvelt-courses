"use client";

import { useId, useState } from "react";
import { Play, X } from "lucide-react";
import styles from "@/app/dashboard/my-learning/[slug]/lessons/[lessonId]/lesson-player.module.css";

export function CourseReviewVideo({ src, title, watch, close }: {
  src: string;
  title: string;
  watch: string;
  close: string;
}) {
  const [open, setOpen] = useState(false);
  const playerId = useId();
  const Icon = open ? X : Play;

  return <div>
    <button type="button" className="button button-secondary" aria-expanded={open} aria-controls={playerId}
      style={{ gap: 8 }}
      onClick={() => setOpen((visible) => !visible)}>
      <Icon size={16} aria-hidden="true" />
      <span>{open ? close : watch}</span>
    </button>
    <div id={playerId} hidden={!open} style={{ marginBlockStart: 12 }}>
      {open && <div className={styles.videoFrame}>
        <iframe src={src} title={title} referrerPolicy="strict-origin-when-cross-origin"
          allow="encrypted-media; picture-in-picture" allowFullScreen />
      </div>}
    </div>
  </div>;
}
