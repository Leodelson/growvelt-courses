"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, RefreshCw, Send } from "lucide-react";
import { ComposerTools, sound, SupportBody } from "./learning-chat-tools";
import Link from "@/app/components/learning-link";
import type { Guide } from "@/app/lib/support/guided-replies";
import styles from "./learning-support-chat.module.css";

type Ticket = { id: string; subject: string; status: "open" | "waiting" | "resolved" };
type Message = { initials?: string; id: string; sender_role: "support" | "customer"; body: string; created_at: string };
type Thread = { case: Ticket; messages: Message[] };
const labels = { open: "Awaiting support", waiting: "Your reply needed", resolved: "Resolved" };
const categories = {
  courses: "Courses and certificates", billing: "Payments and subscriptions",
  teaching: "Teaching and earnings", organizations: "Organizations", account: "Account", other: "Other",
};
const categoryFor: Record<string, keyof typeof categories> = {
  learning: "courses", certificates: "courses", courses: "courses", live: "courses", questions: "courses",
  payments: "billing", teaching: "teaching", earnings: "teaching", organizations: "organizations", account: "account",
};
const endpoint = "/api/learning/support";
const options = { cache: "no-store", credentials: "same-origin" } as const;

export default function LearningHumanSupport({ initials, initialView, ticketId, question, guide, onBack }: {
  initials: string; initialView: "new" | "history"; ticketId?: string; question: string; guide?: Guide; onBack: () => void;
}) {
  const [view, setView] = useState<"new" | "history" | "thread">(ticketId ? "thread" : initialView);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [id, setId] = useState(ticketId ?? "");
  const [thread, setThread] = useState<Thread | null>(null);
  const [topic, setTopic] = useState<string>(categoryFor[guide?.id ?? ""] ?? "other");
  const [subject, setSubject] = useState(guide?.title ?? "");
  const [message, setMessage] = useState(question);
  const input = useRef<HTMLTextAreaElement>(null);
  const seen = useRef<{id: string; last?: string} | null>(null);
  const [gif, setGif] = useState("");
  const [reply, setReply] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "signedOut" | "error">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const sending = useRef(false);
  const loadController = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const lastMessage = thread?.messages.at(-1)?.id;

  function navigate(next: typeof view, ticketId = "") {
    if (sending.current) return;
    setError("");
    seen.current = null;
    setGif("");
    setThread(null);
    setReply("");
    setState("loading");
    setView(next);
    setId(ticketId);
  }

  useEffect(() => {
    const controller = new AbortController();
    loadController.current = controller;
    let timer: number | undefined;
    let reading = false;
    async function load() {
      if (controller.signal.aborted || reading || sending.current || document.hidden) return;
      reading = true;
      window.clearTimeout(timer);
      try {
        const response = await fetch(id ? endpoint + "/" + encodeURIComponent(id) + "?view=chat" : endpoint,
          { ...options, signal: controller.signal });
        if (controller.signal.aborted || sending.current) return;
        if (response.status === 401) { setState("signedOut"); setThread(null); setTickets([]); return; }
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (controller.signal.aborted || sending.current) return;
        if (id) {
          if (data.case?.id !== id || !Array.isArray(data.messages)) throw new Error();
          const last = (data as Thread).messages.filter(m => m.sender_role === "support").at(-1)?.id;
          if (seen.current?.id === id && last && last !== seen.current.last) sound("received");
          seen.current = {id, last};
          setThread(data);
          if (data.case.status !== "resolved") timer = window.setTimeout(load, 30000);
        } else {
          if (!Array.isArray(data.conversations)) throw new Error();
          setTickets(data.conversations);
        }
        setState("ready");
      } catch {
        if (!controller.signal.aborted && !sending.current) setState("error");
      } finally { reading = false; }
    }
    function visibility() {
      if (document.hidden) window.clearTimeout(timer);
      else void load();
    }
    void load();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [id, view, version]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lastMessage, state]);

  const creating = view === "new";
  const body = [reply.trim(), gif && "[GIF: " + gif + "]"].filter(Boolean).join("\n");
  const valid = creating ? subject.trim().length >= 5 && message.trim().length >= 20 : !!body && body.length <= 5000;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || sending.current || state !== "ready") return;
    sound("prepare");
    sending.current = true;
    loadController.current?.abort();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(creating ? endpoint : endpoint + "/" + encodeURIComponent(id), {
        ...options, method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating
          ? { topic, subject: subject.trim(), message: message.trim() }
          : { message: body }),
      });
      if (response.status === 401) { setState("signedOut"); setThread(null); setTickets([]); return; }
      if (!response.ok) {
        if (response.status === 429) setError("Request limit reached. Check your open requests or try again later.");
        else if (response.status === 403) setError(creating ? "Your request wasn’t sent. Check that you’re signed in to Growvelt Learning and try again." : "Your reply wasn’t sent. Check that you still have access to this request.");
        else setError("Unable to send. Check your details and try again.");
        if (!creating) setVersion(v => v + 1);
        return;
      }
      if (creating) {
        const result = await response.json();
        if (!result.id || typeof result.id !== "string") throw new Error();
        setMessage("");
        setSubject("");
        setState("loading");
        setId(result.id);
        setView("thread");
      }
      sound("sent");
      setGif("");
      setReply("");
      if (!creating) setVersion(v => v + 1);
    } catch {
      setError("Delivery couldn’t be confirmed. Check support history before sending again.");
      if (!creating) setVersion(v => v + 1);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return <div className={styles.human}>
    <div className={styles.top}>
      <button type="button" disabled={busy} onClick={onBack}><ArrowLeft size={16} />{ticketId ? "Back to messages" : "Back to chat"}</button>
      {view !== "history" && <button type="button" disabled={busy} onClick={() => navigate("history")}>Support history</button>}
    </div>
    {state === "loading" && <p role="status">Opening Learning support…</p>}
    {state === "signedOut" && <div className={styles.reply}>
      Sign in to send a private message and see your support history.
      <Link href="/sign-in?next=%2Fdashboard%2Fsupport">Sign in to continue <ChevronRight size={16} /></Link>
    </div>}
    {state === "error" && <div role="alert">We couldn’t load this conversation.
      <button type="button" onClick={() => { setState("loading"); setVersion(v => v + 1); }}>Try again</button>
      <Link href="/dashboard/support">Open Learning support</Link>
    </div>}
    {state === "ready" && view === "history" && <div className={styles.history}>
      <strong>Recent support requests</strong>
      {!tickets.length && <p>You haven’t opened any requests yet.</p>}
      {tickets.map(ticket => <button type="button" key={ticket.id} onClick={() => navigate("thread", ticket.id)}>
        <span>{ticket.subject}<small>{labels[ticket.status]}</small></span><ChevronRight size={18} />
      </button>)}
      <button type="button" className={styles.primary} onClick={() => navigate("new")}>New request</button>
      <Link href="/dashboard/support">View all support requests</Link>
    </div>}
    {state === "ready" && creating && <form className={styles.request} onSubmit={submit}>
      <strong>Message Growvelt Support</strong>
      <small>Only the details below go to the team. Leave out passwords, codes and card details.</small>
      {tickets.some(item => item.status !== "resolved") && <button type="button" disabled={busy} onClick={() => navigate("history")}>Continue an open request instead</button>}
      <label>Topic<select value={topic} disabled={busy} onChange={e => setTopic(e.target.value)}>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>Subject<input required minLength={5} maxLength={160} placeholder="At least 5 characters" disabled={busy} value={subject} onChange={e => setSubject(e.target.value)} /></label>
      <label>Message<textarea rows={4} required minLength={20} maxLength={5000} disabled={busy} value={message} onChange={e => setMessage(e.target.value)} /></label>
      <small>{message.trim().length < 20 ? "Enter at least 20 characters." : "The team will reply here and in your support inbox."}</small>
      {error && <p role="alert">{error}</p>}
      <button className={styles.primary} disabled={busy || !valid}>{busy ? "Sending…" : "Send request"}<Send size={16} /></button>
    </form>}
    {state === "ready" && thread && view === "thread" && <>
      <div className={styles.top}>
        <span>{thread.case.subject}<small>{labels[thread.case.status]}</small></span>
        <button aria-label="Refresh conversation" disabled={busy} onClick={() => setVersion(v => v + 1)}><RefreshCw size={16} /></button>
      </div>
      <div className={styles.log} ref={log} role="log" aria-label="Learning support messages" tabIndex={0}>
        {thread.messages.length === 200 && <small>Showing the latest 200 messages.</small>}
        {thread.messages.map(item => <div key={item.id} className={styles.messageRow} data-own={item.sender_role === "customer"}>
          <span aria-hidden="true">{item.initials || (item.sender_role === "support" ? "GS" : initials || "Y")}</span>
          <div className={item.sender_role === "support" ? styles.reply : styles.mine}>
            {item.sender_role === "support" ? <span className="sr-only">Growvelt Support</span> : <strong>You</strong>}
            <SupportBody body={item.body} />
            <small>{new Date(item.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</small>
          </div>
        </div>)}
      </div>
      <form className={styles.compose} onSubmit={submit}>
        <textarea ref={input} aria-label="Reply to support" rows={2} maxLength={5000} placeholder="Write a reply…" required={!gif} disabled={busy}
          value={reply} onChange={e => setReply(e.target.value)} onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); }
          }} />
        <ComposerTools input={input} change={setReply} disabled={busy} gif={gif} select={setGif}/>
        <button disabled={!valid || busy} aria-label="Send reply"><Send size={18} /></button>
      </form>
      <small>{thread.case.status === "resolved" ? "Sending a reply reopens this request." : "Replies refresh automatically while this conversation is open."}</small>
    </>}
    {error && !creating && <p role="alert">{error}</p>}
  </div>;
}
