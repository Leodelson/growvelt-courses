"use client";

import { useState, type RefObject } from "react";
import { Smile } from "lucide-react";
import styles from "./learning-support-chat.module.css";

const reactions = ["Thanks", "Great", "Yes", "Hello", "Wow", "Love"];
const emojis = Array.from("😀😄🙂😂😍🥳🤔😢😊😅🙌👏👍🙏💜🎉🚀✅😉🥰🤣😁🥹😎😇🥲😮😓😩😴🤗🤩🤓🫡🤝👋💪👌🤞👀💯🔥💡📚🎓🌟💙💚💛🧡");

let audio: AudioContext | undefined;
export function sound(kind: "prepare" | "sent" | "received") {
  try {
    if (document.hidden || !window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume().catch(() => {});
    if (kind === "prepare") return;
    const tone = audio.createOscillator(), volume = audio.createGain(), now = audio.currentTime;
    tone.frequency.setValueAtTime(kind === "sent" ? 520 : 660, now);
    if (kind === "received") tone.frequency.exponentialRampToValueAtTime(880, now + .09);
    volume.gain.setValueAtTime(.0001, now);
    volume.gain.exponentialRampToValueAtTime(.065, now + .01);
    volume.gain.exponentialRampToValueAtTime(.0001, now + .16);
    tone.connect(volume).connect(audio.destination);
    tone.start(now);
    tone.stop(now + .17);
  } catch { /* Audio is optional. */ }
}

function Reaction({name}: {name: string}) {
  return <span className={styles.reaction}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={"/support-reactions/" + name + ".gif"} alt={name} width={180} height={120} />
    <span>{name}!</span>
  </span>;
}

export function SupportBody({body}: {body: string}) {
  const match = /(?:^|\n)\[GIF: (\w+)\]$/.exec(body);
  if (!match || !reactions.includes(match[1])) return <>{body}</>;
  return <>{body.slice(0, match.index)}<Reaction name={match[1]} /></>;
}

export function ComposerTools({input, change, disabled, gif, select}: {
  input: RefObject<HTMLTextAreaElement | null>; change: (value: string) => void;
  disabled?: boolean; gif?: string; select?: (value: string) => void;
}) {
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<"emoji" | "gif" | null>(null);
  function insert(symbol: string) {
    const field = input.current;
    if (!field) return;
    const {value, selectionStart: start, selectionEnd: end} = field;
    const next = value.slice(0,start) + symbol + value.slice(end);
    if (next.length > field.maxLength) return;
    change(next);
    setOpen(null);
    field.focus();
    requestAnimationFrame(() => field.setSelectionRange(start + symbol.length, start + symbol.length));
  }
  return <div className={styles.tools} onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null);
  }} onKeyDown={e => {
    if (open && e.key === "Escape") { e.stopPropagation(); setOpen(null); input.current?.focus(); }
  }}>
    <button type="button" disabled={disabled} aria-label="Choose an emoji" aria-expanded={open === "emoji"}
      onClick={() => setOpen(open === "emoji" ? null : "emoji")}><Smile size={20}/></button>
    <button type="button" disabled={disabled} aria-label="Choose a GIF" aria-expanded={open === "gif"}
      onClick={() => setOpen(open === "gif" ? null : "gif")}>GIF</button>
    {gif && <button type="button" disabled={disabled} aria-label="Remove GIF" onClick={() => select?.("")}><Reaction name={gif}/> ×</button>}
    {open && <div className={styles.picker} role="group" aria-label={open === "gif" ? "GIF picker" : "Emoji picker"} onMouseDown={e => e.preventDefault()}>
      {open === "emoji" ? <>{emojis.slice(0, more ? emojis.length : 18).map((icon,index) => <button type="button" key={icon + index} aria-label={"Insert " + icon} onClick={() => insert(icon)}>{icon}</button>)}{!more && <button type="button" onClick={() => setMore(true)}>More emoji</button>}</>
        : select ? reactions.map(name => <button type="button" key={name} aria-label={"Select " + name + " GIF"} onClick={() => {select(name); setOpen(null); input.current?.focus();}}><Reaction name={name}/></button>)
        : <><span>Open a support request to send GIFs in replies.</span>{reactions.map(name => <Reaction key={name} name={name}/>)}</>}
    </div>}
  </div>;
}
