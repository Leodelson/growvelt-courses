"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, Mail, ChevronRight, ArrowUpRight, BookOpen, CircleCheck, UserRound } from "lucide-react";
import { ComposerTools, sound } from "./learning-chat-tools";
import LearningHumanSupport from "./learning-human-support";
import Link from "@/app/components/learning-link";
import { guidedReply, type Answer, type Guide } from "@/app/lib/support/guided-replies";
import { availability } from "@/app/lib/support/availability";
import type { SupportConversationPreview } from "./learning-help-assistant";
import styles from "./learning-support-chat.module.css";

type Turn = { question: string; answer: Answer; time: string };
const suggestions = ["My courses", "Certificates", "Live sessions", "Payments"];

function Team({back}: {back?: () => void}) {
  const [hours, setHours] = useState(() => availability());
  useEffect(() => {
    const timer = window.setInterval(() => setHours(availability()), 30000);
    return () => clearInterval(timer);
  }, []);
  return <div className={styles.team}>
    {back ? <button type="button" aria-label="Back to messages" onClick={back}><ArrowLeft size={19}/></button> : <span className={styles.avatar}/>}
    <div><strong>{back ? "Growvelt Assistant" : "Growvelt Support Team"}</strong><small>Mon–Fri, 9:00 AM–5:00 PM WAT</small></div>
    <span data-open={hours.open}>{hours.open ? "Team online" : "Team offline"}</span>
    <p>{hours.detail}</p>
  </div>;
}

function AssistantReply({ children, time, guide }: { children: ReactNode; guide?: Guide; time?: string }) {
  return <div className={styles.assistantRow}>
    <span className={styles.avatar} aria-hidden="true"/>
    <div className={styles.bubbleStack}>
      <div className={styles.reply}>{children}</div>
      {guide && <details className={styles.guide}>
        <summary><BookOpen size={16} aria-hidden="true"/>Open recommended guide</summary>
        <strong>{guide.title}</strong>
        <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <Link href={guide.href}>{guide.action} <ArrowUpRight size={15} /></Link>
      </details>}
      <small>Growvelt Assistant{time && " · " + time}</small>
    </div>
  </div>;
}

function Typing() {
  return <span className={styles.typing} role="status">Assistant is typing<i/><i/><i/></span>;
}

export default function LearningSupportChat({ initials, topics, recent, state, refresh }: {
  initials: string; topics: Guide[]; recent: SupportConversationPreview[]; state: string; refresh: () => void;
}) {
  const [view, setView] = useState<"home" | "chat" | "thread">("home");
  const [ticket, setTicket] = useState("");
  function back() { setView("home"); refresh(); }
  if (view === "chat") return <Conversation initials={initials} topics={topics} back={back}/>;
  if (view === "thread") return <LearningHumanSupport initials={initials} initialView="history" ticketId={ticket} question="" onBack={back}/>;
  return <div className={styles.home}>
    <Team/>
    <h3>Recent messages</h3>
    {state === "ready" && recent.length > 0 ? <div className={styles.recent}>
      {recent.map(item => <button key={item.id} type="button" onClick={() => { setTicket(item.id); setView("thread"); }}>
        <span className={styles.customerAvatar} aria-hidden="true">{initials || <UserRound size={18}/>}</span><span><strong>{item.subject}</strong>
        <small>{item.latest_message || "Open conversation"}</small>
        <small>{new Date(item.latest_message_at ?? item.updated_at).toLocaleDateString()}</small></span><ChevronRight size={16}/>
      </button>)}
    </div> : <p role="status">{state === "error" ? "Recent messages couldn’t load." : state === "signed-out" ?
      "Sign in to see your private support messages." : state === "ready" ? "Your support requests will appear here." : "Loading messages…"}</p>}
    <section><h3>How can we help?</h3><p>Ask Growvelt Assistant about your courses or account. If you need more help, you can message our support team here.</p></section>
    <button type="button" className={styles.start} onClick={() => setView("chat")}>Start a new conversation <Send size={17}/></button>
    <a href="mailto:support@growvelt.com?subject=Growvelt%20Learning%20support"><Mail size={16}/>Email support</a>
  </div>;
}

function Outgoing({ initials, children }: { initials: string; children: ReactNode }) {
  return <div className={styles.messageRow} data-own="true">
    <span aria-hidden="true">{initials || <UserRound size={17}/>}</span>
    <div className={styles.mine}>{children}</div>
  </div>;
}

function Conversation({initials, topics, back}: { initials: string; topics: Guide[]; back: () => void }) {
  const [greeting, setGreeting] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setGreeting(false), 850);
    return () => window.clearTimeout(timer);
  }, []);
  const [support, setSupport] = useState<"history" | "new" | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState("");
  const transcript = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => {
      const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const answer = guidedReply(pending, topics);
      setTurns(previous => [...previous, { question: pending, answer, time }]);
      sound("received");
      setPending("");
    }, 950);
    return () => window.clearTimeout(timer);
  }, [pending, topics]);

  useEffect(() => {
    const log = transcript.current;
    if (log && !support) log.scrollTop = log.scrollHeight;
  }, [turns, pending, support]);

  function ask(text: string) {
    if (pending || !text.trim()) return;
    setGreeting(false);
    sound("sent");
    setPending(text.trim());
    input.current?.focus();
  }

  if (support) {
    const last = turns.at(-1);
    return <LearningHumanSupport initials={initials} initialView={support} question={last?.question ?? ""}
      guide={last?.answer.guide} onBack={() => setSupport(null)} />;
  }
  return <div className={styles.chat}>
    <Team back={back}/>
    <div className={styles.log} ref={transcript} role="log" aria-label="Automated chat" tabIndex={0}>
      {greeting ? <Typing/> : <AssistantReply>Hi! I’m Growvelt Assistant. I can help you find a course, resume a lesson, check a payment or get your certificate. Choose a topic or type your question.</AssistantReply>}
      {!greeting && !turns.length && !pending && <div className={styles.actions}>
        <strong>What can I help you with?</strong>
        <small>Choose a topic and edit your message before sending.</small>
        {suggestions.map(item => <button type="button" key={item} onClick={() => {setDraft(item); input.current?.focus();}}>{item}</button>)}
        <button type="button" onClick={() => setSupport("new")}><UserRound size={16} aria-hidden="true"/>Talk to support team</button>
      </div>}
      {turns.map(({ question, answer, time }, index) => <div key={index} className={styles.turn}>
        <Outgoing initials={initials}>{question}</Outgoing>
        <AssistantReply time={time} guide={answer.guide}>{answer.body}</AssistantReply>
        {index === turns.length - 1 && !pending && answer.guide && <div className={styles.feedback}>
          <strong>Did the guide solve your issue?</strong>
          <button type="button" onClick={() => ask("This solved it")}><CircleCheck size={16} aria-hidden="true"/>This solved it</button>
          <button type="button" onClick={() => setSupport("new")}><UserRound size={16} aria-hidden="true"/>Talk to support team</button>
        </div>}
        {answer.support && index === turns.length - 1 && !pending && <div className={styles.actions}>
          <button type="button" onClick={() => setSupport("new")}><UserRound size={16} aria-hidden="true"/>Talk to support team</button>
        </div>}
      </div>)}
      {pending && <div className={styles.turn}>
        <Outgoing initials={initials}>{pending}</Outgoing>
        <Typing/>
      </div>}
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      if (!pending && draft.trim()) { ask(draft); setDraft(""); }
    }}>
      <textarea ref={input} rows={2} maxLength={2000} placeholder="What can we help you with?" aria-label="Message Growvelt Assistant"
        value={draft} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
      <ComposerTools input={input} change={setDraft} />
      <small className={styles.keys}>Enter to send · Shift + Enter for a new line</small>
      <button type="submit" disabled={!!pending || !draft.trim()} aria-label="Send message"><Send size={19} /></button>
    </form>
    <small>Leaving this chat clears automated replies. Never share passwords, codes or card details.</small>
  </div>;
}
