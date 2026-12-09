"use client";

import { useId, useState } from "react";
import { Play } from "lucide-react";
import styles from "@/app/dashboard/my-learning/[slug]/lessons/[lessonId]/lesson-player.module.css";

export function CourseReviewVideo({ src, title, watch, close }: {
  src: string;
  title: string;
  watch: string;
  close: string;
}) {
  const [open, setOpen] = useState(false);
  const playerId = useId();

  return <div>
    <button type="button" className="button button-secondary" aria-expanded={open} aria-controls={playerId}
      onClick={() => setOpen((visible) => !visible)}>
      <Play size={16} aria-hidden="true" /> {open ? close : watch}
    </button>
    <div id={playerId} hidden={!open}>
      {open && <div className={styles.videoFrame}>
        <iframe src={src} title={title} referrerPolicy="strict-origin-when-cross-origin"
          allow="encrypted-media; picture-in-picture" allowFullScreen />
      </div>}
    </div>
  </div>;
}
