"use client";

import { ArrowRightLeft, CircleCheck, Send, UserCheck } from "lucide-react";
import { routeCase } from "../../admin/support/actions";
import s from "../../admin/support/page.module.css";
import { ComposerTools, SupportBody } from "@/app/components/learning-chat-tools";
import { BackLabel } from "@/app/components/back-label";
import { FormEvent, useCallback, useState, useRef, useEffect } from "react";
import Link from "@/app/components/learning-link";
import { useRouter } from "next/navigation";
import styles from "../support.module.css";

type SupportCase = { assigned_admin_id?: string | null; transfer_target?: string | null; id: string; user_id: string; topic: string; subject: string; status: "open" | "waiting" | "resolved"; created_at: string; updated_at: string };
type Message = { id: string; sender_role: "customer" | "support"; body: string; created_at: string };

function formatDate(value: string) { return `${new Date(value).toISOString().slice(0, 16).replace("T", " ")} UTC`; }

export function SupportConversation({ initialCase, initialMessages, isAdmin, customer, viewer, agents = [] }: { customer?: { label: string; initials: string }; viewer?: string; agents?: {id: string; display_name: string}[]; initialCase: SupportCase; initialMessages: Message[]; isAdmin: boolean }) {
  const router = useRouter();
  const [caseRecord, setCaseRecord] = useState(initialCase);
  const [messages, setMessages] = useState(initialMessages);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/learning/support/${caseRecord.id}`, { credentials: "same-origin", cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "This request could not be refreshed.");
      setCaseRecord(payload.case as SupportCase);
      setMessages(payload.messages as Message[]);
      setNotice("Request updated.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This request could not be refreshed."); }
  }, [caseRecord.id]);

  async function sendReply(event: FormEvent, text = reply) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/learning/support/${caseRecord.id}`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text }) });
      const payload = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(payload?.error ?? "Your reply could not be sent.");
      setReply(""); setGif("");
      if (!isAdmin) await refresh();
      setNotice("Reply sent.");
      router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your reply could not be sent."); }
    finally { setBusy(false); }
  }

  async function resolveCase() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/learning/support/${caseRecord.id}`, { method: "PATCH", credentials: "same-origin" });
      const payload = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(payload?.error ?? "This request could not be resolved.");
      await refresh(); setNotice("Request marked as resolved."); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "This request could not be resolved."); }
    finally { setBusy(false); }
  }

  const thread = isAdmin ? initialMessages : messages;
  const [target, setTarget] = useState("");
  const [gif, setGif] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [thread]);
  if (isAdmin && customer) {
    const owner = initialCase.assigned_admin_id;
    const pending = initialCase.transfer_target;
    const resolved = initialCase.status === "resolved";
    const mine = !resolved && owner === viewer;
    const choices = agents.filter(a => a.id !== viewer && a.id !== initialCase.user_id);
    const assigned = agents.find(a => a.id === (pending || owner))?.display_name ?? "another team member";
    const body = [reply.trim(), gif && "[GIF: " + gif + "]"].filter(Boolean).join("\n");
    async function route(to: string | null) {
      setError(""); setNotice(""); setBusy(true);
      try {
        if (!await routeCase(initialCase.id, to)) setError("Assignment changed or unavailable. Refresh the inbox.");
        else { setTarget(""); setNotice(to ? "Transfer requested." : "Conversation accepted."); }
        router.refresh();
      } catch { setError("Couldn’t confirm the assignment. Refresh the inbox."); }
      finally { setBusy(false); }
    }
    return <section className={s.room}>
      <header>
        <Link className={s.back} href="/dashboard/support/inbox"><BackLabel>Conversations</BackLabel></Link>
        <h2>{customer.label}</h2><div>{initialCase.subject} · {initialCase.topic}</div>
        <div className={s.controls}>
          {resolved ? <strong>Resolved</strong> : mine ? <>
            <select aria-label="Transfer to" disabled={!choices.length || busy} value={target} onChange={e => setTarget(e.target.value)}>
              <option value="">{choices.length ? "Transfer to…" : "No other verified agents"}</option>
              {choices.map(agent => <option key={agent.id} value={agent.id}>{agent.display_name}</option>)}
            </select>
            <button disabled={!target || busy || !!reply || !!gif} onClick={() => void route(target)}><ArrowRightLeft size={16}/>Transfer</button>
            <button className={s.resolve} disabled={busy || !!reply || !!gif} onClick={() => void resolveCase()}><CircleCheck size={16}/>Mark resolved</button>
          </> : !owner && (!pending || pending === viewer) ?
            <button className={s.primary} disabled={busy} onClick={() => void route(null)}><UserCheck size={17}/>Accept conversation</button>
            : <strong>{pending ? "Transfer pending for " : "Assigned to "}{assigned}</strong>}
        </div>
        {error && <p role="alert">{error}</p>}{notice && <small role="status">{notice}</small>}
      </header>
      <div ref={log} className={s.log} aria-live="polite">
        {thread.length === 200 && <small>Latest 200 messages</small>}
        {thread.map(message => {
          const staff = message.sender_role === "support";
          return <article key={message.id} data-team={staff}>
            <b className={s.avatar} aria-hidden="true">{staff ? "GS" : customer.initials}</b>
            <div><SupportBody body={message.body}/><small>{staff ? "Growvelt team" : customer.label} · {formatDate(message.created_at)}</small></div>
          </article>;
        })}
      </div>
      <form onSubmit={e => { e.preventDefault(); if (mine && !busy && body && body.length <= 5000) void sendReply(e, body); }}>
        <textarea ref={input} rows={2} maxLength={5000} aria-label="Write a reply" disabled={busy || !mine}
          placeholder={resolved ? "Conversation resolved" : mine ? "Write a reply…" : "Accept the conversation to reply."}
          value={reply} onChange={e => setReply(e.target.value)}/>
        <div className={s.controls}>
          <ComposerTools input={input} disabled={busy || !mine} gif={gif} select={setGif} change={setReply}/>
          {body.length > 5000 && <small>Shorten your reply to 5,000 characters.</small>}
          <button className={s.primary} type="submit" aria-label="Send reply" disabled={busy || !mine || !body || body.length > 5000}><Send size={18}/></button>
        </div>
      </form>
    </section>;
  }
  const backHref = "/dashboard/support";
  const statusLabel = caseRecord.status === "resolved" ? "Resolved" : caseRecord.status === "open" ? "Awaiting Growvelt team" : "Your reply needed";
  return <main className={styles.page}>
    <Link className={styles.back} href={backHref}><BackLabel>Your support requests</BackLabel></Link>
    <header className={styles.hero}><p className="eyebrow">Growvelt support</p><div className={styles.threadTitle}><div><h1>{caseRecord.subject}</h1><p>{caseRecord.topic} · opened {formatDate(caseRecord.created_at)}</p></div><span className={`${styles.status} ${caseRecord.status === "open" ? styles.open : caseRecord.status === "waiting" ? styles.waiting : styles.resolved}`}>{statusLabel}</span></div></header>
    <section className={styles.card}><div className={styles.sectionHeading}><div><h2>Conversation</h2><p>Never include passwords, card numbers, or secret keys.</p></div><button className="button button-secondary" type="button" onClick={() => void refresh()} disabled={busy}>Refresh</button></div>
      {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.success} role="status">{notice}</p>}
      <div className={styles.thread} data-viewer="learner" aria-live="polite">{messages.map((message) => <article className={`${styles.message} ${message.sender_role === "support" ? styles.support : styles.customer}`} key={message.id}><strong>{message.sender_role === "support" ? "Growvelt team" : "You"}</strong><p><SupportBody body={message.body}/></p><small>{formatDate(message.created_at)}</small></article>)}</div>
    </section>
    <form className={styles.card} onSubmit={event => void sendReply(event)}><h2>{caseRecord.status === "resolved" ? "Reopen this request" : "Write a reply"}</h2><p>A Growvelt team member will reply in this conversation.</p><label htmlFor="support-reply">Message <span className="required-mark" aria-hidden="true">*</span></label><textarea id="support-reply" required maxLength={5000} rows={6} value={reply} onChange={(event) => setReply(event.target.value)} /><div className={styles.actions}><button className="button button-primary" type="submit" disabled={busy || !reply.trim()}>{busy ? "Sending…" : "Send reply"}</button></div></form>
  </main>;
}
