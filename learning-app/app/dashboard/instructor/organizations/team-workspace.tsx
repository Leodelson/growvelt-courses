"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { OrganizationMember } from "@/app/lib/instructor/organizations";
import { OrganizationMemberRevocation } from "@/app/components/instructor/organization-invitation-controls";
import css from "./team.module.css";

type Member = OrganizationMember & { photo?: string };

function Avatar({ member }: { member: Member }) {
  const [failed, setFailed] = useState("");
  const initials = (member.full_name?.trim() || member.email).split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase();
  return <span className={css.avatar} aria-hidden="true">
    {member.photo && failed !== member.photo
      ? <img alt="" src={member.photo} loading="lazy" onError={() => setFailed(member.photo!)} />
      : initials}
  </span>;
}

export function TeamWorkspace({name, organizationId, members, pending, owner, logo, cover, badge, details, courses, invitations, profile}: {
  name: string; organizationId: number; members: Member[]; pending: number; owner: boolean;
  logo?: string | null; cover?: string | null; badge?: ReactNode; details: ReactNode; courses: ReactNode; invitations: ReactNode; profile: ReactNode;
}) {
  const [tab, setTab] = useState("Team members");
  const [query, setQuery] = useState("");
  const active = members.filter(m => m.status === "active").length;
  const visible = members.filter(m => [m.full_name, m.email].some(value => value?.toLowerCase().includes(query.trim().toLowerCase())));
  const [failedLogo, setFailedLogo] = useState("");
  const [failedCover, setFailedCover] = useState("");
  const Heading = owner ? "h1" : "h2";
  return <section className={css.workspace}>
    <header className={css.hero}>
      <div className={css.cover}>
        {cover && cover !== failedCover && <img alt="" src={cover} onError={() => setFailedCover(cover)} />}
      </div>
      <div className={css.identity}>
        <span className={css.logo} aria-hidden="true">
          {logo && logo !== failedLogo ? <img alt="" src={logo} onError={() => setFailedLogo(logo)} /> : name.charAt(0).toUpperCase()}
        </span>
        <Heading>{name}{badge && <>&#8288;{badge}</>}</Heading>
        {details}
        <p>{active} active {active === 1 ? "member" : "members"}{owner && <> &middot; {pending} pending {pending === 1 ? "invitation" : "invitations"}</>}</p>
      </div>
      {owner && <button type="button" className="button button-primary" onClick={() => {
        setTab("Invitations");
        requestAnimationFrame(() => document.getElementById("invite-" + organizationId)?.focus());
      }}><Plus size={18} aria-hidden="true" /> Invite instructor</button>}
    </header>
    <nav aria-label={name + " sections"} className={css.tabs}>
      {["Team members","Courses",...(owner ? ["Invitations","Profile"] : [])].map(label =>
        <button type="button" key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>{label}</button>)}
      <Link href={`/dashboard/instructor/organizations/${organizationId}/insights`}>Insights</Link>
    </nav>
    <section hidden={tab !== "Team members"}>
      <div className={css.toolbar}><h2>Team members</h2>
        <input type="search" aria-label="Search by name or email" placeholder="Search by name or email" value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <div className={css.grid}>
        {visible.map(member => <section className={css.card} key={member.member_id + member.granted_at}>
          {owner && member.role !== "owner" && member.status === "active" && <div className={css.actions}>
            <OrganizationMemberRevocation organizationId={organizationId} memberId={member.member_id} memberName={member.full_name || member.email} />
          </div>}
          <Avatar member={member} />
          <strong>{member.full_name || member.email}</strong>
          {member.full_name && <small>{member.email}</small>}
          <span>{member.role}</span>
          <small className={member.status === "active" ? css.active : undefined}>&#9679; {member.status === "revoked" ? "Removed" : member.status}</small>
        </section>)}
      </div>
      {!visible.length && <p role="status">{members.length ? "No members match your search." : "No organization members were found."}</p>}
    </section>
    <section hidden={tab !== "Courses"}>{courses}</section>
    {owner && <section hidden={tab !== "Invitations"}>{invitations}</section>}
    {owner && <section hidden={tab !== "Profile"}>{profile}</section>}
  </section>;
}
