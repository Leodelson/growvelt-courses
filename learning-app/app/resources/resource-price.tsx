import { Heart } from "lucide-react";
import { CourseRatingSummary } from "@/app/components/learning/course-rating-summary";
import type { CourseRating } from "@/app/lib/catalog/course-ratings";
import css from "./resource-price.module.css";

export type Feedback = CourseRating & { likes?: number; liked?: boolean; myRating?: number | null };

export function ResourcePrice({ price, item, show, onLike }: {
  price: string; item: Feedback; show: boolean; onLike?: () => void;
}) {
  const heart = <><Heart aria-hidden size={17} fill={item.liked ? "currentColor" : "none"}/>{item.likes ?? 0}</>;
  return <div className={css.row}>
    <strong>{price}</strong>
    {show && item.ratingCount !== undefined && <div className={css.stats}>
      <CourseRatingSummary averageRating={item.averageRating} ratingCount={item.ratingCount}/>
      {onLike ? <button className={css.heart} type="button" aria-pressed={!!item.liked}
        aria-label={"Like resource, "+item.likes+" likes"} onClick={onLike}>{heart}</button>
        : <span className={css.heart} role="img" aria-label={item.likes+" likes"}>{heart}</span>}
    </div>}
  </div>;
}
