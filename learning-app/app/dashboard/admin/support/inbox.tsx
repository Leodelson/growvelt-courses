import { redirect, notFound } from "next/navigation";
import { Headphones } from "lucide-react";
import Link from "@/app/components/learning-link";
import { RefreshInbox } from "./refresh";
import { createClient } from "@/app/lib/supabase/server";
import { createAdminClient } from "@/app/lib/supabase/admin";
import { SupportConversation } from "../../support/[id]/conversation";
import s from "./page.module.css";

async function identities(ids: string[]) {
  const labels = new Map<string, { label: string; initials: string }>();
  if (!ids.length) return labels;
  try {
    const admin = createAdminClient();
    const [profiles, instructors] = await Promise.all([
      admin.from("profiles").select("id,full_name").in("id", ids),
      admin.from("instructor_profiles").select("user_id").in("user_id", ids).eq("approval_status", "approved"),
    ]);
    const approved = new Set(instructors.data?.map(row => row.user_id));
    for (const id of ids) {
      const name = profiles.data?.find(row => row.id === id)?.full_name?.trim();
      const parts: string[] = name && !name.includes("@") ? name.split(/\s+/) : [];
      const role = instructors.error ? "User" : approved.has(id) ? "Instructor" : "Learner";
      labels.set(id, {
        label: parts.length ? parts[0] + " · " + role : role,
        initials: parts.slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase() || role[0],
      });
    }
  } catch {
    // Profile availability must never block replying.
  }
  return labels;
}

export async function Inbox({ selected }: { selected?: string }) {

  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user || !(await db.rpc("learning_support_staff")).data) redirect("/dashboard");
  const { data: agents, error: rosterError } = await db.rpc("learning_support_agents");
  const fields = "id,user_id,topic,subject,status,assigned_admin_id,transfer_target,last_message_at,created_at,updated_at";
  const { data, error } = await db.from("learning_support_conversations").select(fields)
    .neq("user_id", user.id).order("last_message_at", { ascending: false }).limit(100);
  const cases = data ?? [];
  const active = selected ? cases.find(row => row.id === selected) ??
    (await db.from("learning_support_conversations").select(fields).eq("id", selected).maybeSingle()).data : cases[0];
  if (selected && (!active || active.user_id === user.id)) notFound();
  const [people, thread] = await Promise.all([
    identities([...new Set([...cases.map(row => row.user_id), ...(active ? [active.user_id] : [])])]),
    active ? db.from("learning_support_messages").select("id,sender_role,body,created_at")
      .eq("conversation_id", active.id).order("created_at", { ascending: false }).limit(200) : null,
  ]);
  const staff: {id: string; display_name: string}[] = agents ?? [];
  const who = (id: string) => id === user.id ? "you" : staff.find(agent => agent.id === id)?.display_name ?? "team member";
  const person = (id: string) => people.get(id) ?? { label: "User", initials: "U" };
  return <main className={s.inbox}>
    <header className={s.heading}>
      <div><strong>Support workspace</strong><h1>Support inbox</h1>
        <small>Latest 100 requests · {cases.filter(c => c.status === "open").length} need a reply · {cases.filter(c => c.status === "waiting").length} waiting · {cases.filter(c => c.status === "resolved").length} resolved</small>
      </div>
      <Link href="/dashboard/support">View learner support page</Link>
    </header>
    <div className={s.workspace} data-selected={!!selected}>
      <nav className={s.list} aria-label="Support conversations">
        <h2><Headphones size={19}/> Conversations <span>{cases.length}</span></h2>
        <div>{error ? <p role="alert">Couldn’t load the inbox.</p> : !cases.length ? <p>No support requests yet.</p> : cases.map(item => {
          const customer = person(item.user_id);
          return <Link href={`/dashboard/support/${item.id}`} prefetch={false} key={item.id} aria-current={item.id === active?.id ? "page" : undefined}>
            <b className={s.avatar}>{customer.initials}</b>
            <div><strong>{customer.label}</strong><div>{item.subject}</div>
              <div>{item.transfer_target ? "Transfer to " + who(item.transfer_target) : item.assigned_admin_id ? "Assigned to " + who(item.assigned_admin_id) : "Unassigned"}</div>
              <small>{item.status === "open" ? "Needs reply" : item.status === "waiting" ? "Waiting" : "Resolved"} · {new Date(item.last_message_at).toISOString().slice(0,16).replace("T"," ")} UTC</small>
            </div>
          </Link>;
        })}</div>
        <RefreshInbox />{rosterError && <small role="alert">Transfer list unavailable</small>}
      </nav>
      <div className={s.detail}>
        {active && thread?.data ? <SupportConversation key={active.id + ":" + (active.assigned_admin_id ?? "") + ":" + (active.transfer_target ?? "")} viewer={user.id} agents={staff} initialCase={active} initialMessages={thread.data.slice().reverse()} isAdmin customer={person(active.user_id)} />
          : <p>{active ? "Couldn’t load messages. Refresh to try again." : "Select a conversation to read and reply."} <Link href="/dashboard/support/inbox">Back to inbox</Link></p>}
      </div>
    </div>
  </main>;
}
