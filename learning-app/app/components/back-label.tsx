import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./back-label.module.css";

export function BackLabel({ children }: { children: ReactNode }) {
  return <span className={styles.label}>
    <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
    <span>{children}</span>
  </span>;
}
