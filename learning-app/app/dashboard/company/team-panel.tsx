"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { TeamSpotlightArt } from "@/app/components/learning/dashboard-spotlight-art";
import ui from "./training.module.css";

type Props = {
  name: string; role: string; single: boolean;
  employees: number; pending: number; count: number | null;
  roster: ReactNode; seats: ReactNode; invitations: ReactNode;
  free: ReactNode; paid: ReactNode; progress: ReactNode;
};

export function TeamPanel(props: Props) {
  const { name, role, employees, pending, count, single } = props;
  const [view, setView] = useState("Employees");
  const panel = useRef<HTMLDivElement>(null);
  const manager = count !== null;
  const Heading = single ? "h1" : "h2";
  const sections = manager ? ["Employees","Assignments","Invitations","Progress"] : ["Employees"];
  function reveal(label: string) {
    setView(label);
    requestAnimationFrame(() => {
      panel.current?.focus({preventScroll:true});
      panel.current?.scrollIntoView({block:"nearest"});
    });
  }
  return <section className={ui.workspace}>
    <header className={ui.hero}>
      <div>
        <p className="eyebrow">Team Training &middot; {role}</p>
        <Heading>{name}</Heading>
        <p>{manager ? "Manage employee access and course assignments." : "Meet your team and see workspace access."}</p>
        {manager && <div className={ui.actions}>
          <button className="button button-primary" onClick={() => reveal("Assignments")}>Assign free courses</button>
          <button className="button button-secondary" onClick={() => reveal("Buy paid courses")}>Buy paid courses</button>
        </div>}
      </div>
      <div className={ui.slides}><TeamSpotlightArt /></div>
    </header>
    <dl className={ui.stats}>
      <div><dt>Employees</dt><dd>{employees}</dd></div>
      <div><dt>Pending invitations</dt><dd>{pending}</dd></div>
      {manager && <div><dt>Assignments</dt><dd>{count}</dd></div>}
    </dl>
    {manager && <nav className={ui.nav} aria-label={name + " training"}>
      {sections.map(label => <button key={label} aria-pressed={view === label || (label === "Assignments" && view === "Buy paid courses")} onClick={() => setView(label)}>{label}</button>)}
      <Link href="/dashboard/company/reports">Employee reports</Link>
      <Link href="/dashboard/company/billing">Purchase history</Link>
    </nav>}
    <div ref={panel} tabIndex={-1} className={ui.panel}>
      <div hidden={manager && view !== "Employees"}>
        <div className={ui.split}>
          <div className={ui.box}>{props.roster}</div>
          <aside className={ui.box}>
            <h3>Employee access</h3>
            {props.seats}
            {manager && <button className="button button-primary" onClick={() => reveal("Invitations")}>+ Invite employee</button>}
          </aside>
        </div>
      </div>
      {manager && <>
        <div hidden={view !== "Invitations"} className={ui.box}>{props.invitations}</div>
        <div hidden={view !== "Progress"} className={ui.box}>{props.progress}</div>
        <div hidden={view !== "Assignments" && view !== "Buy paid courses"} className={ui.box}>
          <div className={ui.actions}>
            <button className="button button-secondary" aria-pressed={view === "Assignments"} onClick={() => setView("Assignments")}>Assign free courses</button>
            <button className="button button-secondary" aria-pressed={view === "Buy paid courses"} onClick={() => setView("Buy paid courses")}>Buy paid courses</button>
          </div>
          <div hidden={view !== "Assignments"}>{props.free}</div>
          <div hidden={view !== "Buy paid courses"}>{props.paid}</div>
        </div>
      </>}
    </div>
  </section>;
}

export function MemberAvatar({src, children}: {src?: string; children: ReactNode}) {
  const [broken, setBroken] = useState("");
  return <span className={ui.avatar} aria-hidden="true">
    {src && src !== broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(src)} /> : children}
  </span>;
}
