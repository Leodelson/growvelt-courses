"use client";

import { useEffect, useRef, useState } from "react";
import { History, Send, RotateCcw, ArrowUpRight } from "lucide-react";
import { ComposerTools, sound } from "./learning-chat-tools";
import LearningHumanSupport from "./learning-human-support";
import Link from "@/app/components/learning-link";
import { guidedReply, type Answer, type Guide } from "@/app/lib/support/guided-replies";
import styles from "./learning-support-chat.module.css";

type Turn = { question: string; answer: Answer; time: string };
const suggestions = ["My courses", "Certificates", "Live sessions", "Payments"];

export default function LearningSupportChat({ topics }: { topics: Guide[] }) {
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
    sound("sent");
    setPending(text.trim());
    input.current?.focus();
  }

  if (support) {
    const last = turns.at(-1);
    return <LearningHumanSupport initialView={support} question={last?.question ?? ""}
      guide={last?.answer.guide} onBack={() => setSupport(null)} />;
  }
  return <div className={styles.chat}>
    <div className={styles.top}>
      <button type="button" onClick={() => setSupport("history")}><History size={16} />Support history</button>
      {!!turns.length && <button type="button" disabled={!!pending} onClick={() => {
        setTurns([]);
        setDraft("");
        input.current?.focus();
      }}><RotateCcw size={15} />New chat</button>}
    </div>
    <div className={styles.log} ref={transcript} role="log" aria-label="Automated chat" tabIndex={0}>
      <div className={styles.reply}>
        <strong>Growvelt Assistant</strong>
        Hi! I’m your automated Learning assistant. What can I help you with?
      </div>
      {!turns.length && !pending && <div className={styles.actions}>
        {suggestions.map(item => <button type="button" key={item} onClick={() => ask(item)}>{item}</button>)}
        <button type="button" onClick={() => setSupport("new")}>Talk to support</button>
      </div>}
      {turns.map(({ question, answer, time }, index) => <div key={index} className={styles.turn}>
        <div className={styles.mine}>{question}</div>
        <div className={styles.reply}>
          {answer.body}
          {answer.guide && <details>
            <summary>View guide · {answer.guide.title}</summary>
            <ol>{answer.guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
            <Link href={answer.guide.href}>{answer.guide.action} <ArrowUpRight size={15} /></Link>
          </details>}
          <small>{time}</small>
        </div>
        {index === turns.length - 1 && !pending && answer.guide && <div className={styles.actions}>
          <button type="button" onClick={() => ask("This solved it")}>This solved it</button>
          <button type="button" onClick={() => setSupport("new")}>Talk to support</button>
        </div>}
        {answer.support && index === turns.length - 1 && !pending && <div className={styles.actions}>
          <button type="button" onClick={() => setSupport("new")}>Talk to support</button>
        </div>}
      </div>)}
      {pending && <div className={styles.turn}>
        <div className={styles.mine}>{pending}</div>
        <span className={styles.typing} role="status">Assistant is typing<i/><i/><i/></span>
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
      <button type="submit" disabled={!!pending || !draft.trim()} aria-label="Send message"><Send size={19} /></button>
    </form>
    <small>Chat clears when you leave Messages or close the assistant. Never share passwords, codes or card details.</small>
  </div>;
}
