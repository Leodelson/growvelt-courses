import { Skeleton } from "@/app/components/ui/skeleton";
import styles from "./workspace.module.css";

export default function ResourceLoading(){
  return <section aria-busy="true" aria-label="Loading digital resources" className={styles.loading}>
    <Skeleton style={{height:152}}/>
    <Skeleton style={{height:44,width:"min(100%, 420px)"}}/>
    <div className={styles.cards}>
      {[1,2,3].map(id=><Skeleton key={id} style={{height:190}}/>)}
    </div>
  </section>;
}
