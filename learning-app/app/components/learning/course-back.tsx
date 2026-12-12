import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import styles from "./course-back.module.css";

export function CourseBack({ href, children, prefetch }: { href: string; children: React.ReactNode; prefetch?: boolean }) {
  return <Link className={styles.back} href={href} prefetch={prefetch}>
    <ArrowLeft size={17} strokeWidth={1.9} aria-hidden="true" />
    <span>{children}</span>
  </Link>;
}
