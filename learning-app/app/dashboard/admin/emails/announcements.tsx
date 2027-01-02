"use client";

import { useState, useRef } from "react";
import { announcementLinks, maxTitle, maxBody, type AnnouncementLink } from "@/app/lib/learning/instructor-announcements";
import css from "./announcements.module.css";

export function InstructorAnnouncements() {
  const [review, setReview] = useState<{review:string; count:number} | null>(null);
  const [title,setTitle] = useState("");
  const [body,setBody] = useState("");
  const [link,setLink] = useState<AnnouncementLink>("courses");
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const disabled = busy || !title.trim() || !body.trim();

  async function submit(action:"test"|"review"|"publish") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("Working…");
    try {
      const response = await fetch("/api/learning/admin/emails/announcements", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,title,body,link,review:review?.review}),
      });
      const data = await response.json();
      if (!response.ok) {
        setReview(null);
        setMessage(data.error || "Please review and try again.");
      } else if (action === "review") {
        setReview(data);
        setMessage("Check the audience and message before publishing.");
      } else if (action === "test") {
        setMessage(data.inserted ? "Private test saved. Refresh and open your notification bell." : "Test already saved to your notifications.");
      } else {
        setReview(null);
        setTitle("");
        setBody("");
        setMessage(`New notifications: ${data.inserted}. Already notified: ${data.count-data.inserted}.`);
      }
    } catch {
      setReview(null);
      setMessage("Result unknown. Retry with identical text and destination to avoid duplicates.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <details className={css.panel}>
    <summary>Instructor announcements</summary>
    <p>Notify all approved instructors through their dashboard bell. No email is sent. Leave out private information.</p>
    {review ? <section>
      <strong>All approved instructors ({review.count})</strong>
      <h3>{title.trim()}</h3><p>{body.trim()}</p>
      <p>Destination: {announcementLinks[link].label}</p>
      <div className={css.actions}>
        <button type="button" className="button" disabled={busy} onClick={()=>{setReview(null);setMessage("");}}>Cancel</button>
        <button type="button" className="button button-primary" disabled={busy} onClick={()=>submit("publish")}>Publish to {review.count} {review.count===1?"instructor":"instructors"}</button>
      </div>
    </section> : <section>
      <label>Title<input disabled={busy} maxLength={maxTitle} value={title} onChange={e=>setTitle(e.target.value)} /></label>
      <label>Message<textarea disabled={busy} rows={4} maxLength={maxBody} value={body} onChange={e=>setBody(e.target.value)} /><small>{body.length} / {maxBody}</small></label>
      <label>Destination<select disabled={busy} value={link} onChange={e=>setLink(e.target.value as AnnouncementLink)}>
        {Object.entries(announcementLinks).map(([key,item])=><option key={key} value={key}>{item.label}</option>)}
      </select></label>
      <div className={css.actions}>
        <button type="button" className="button" disabled={disabled} onClick={()=>submit("test")}>Test in my dashboard</button>
        <button type="button" className="button button-primary" disabled={disabled} onClick={()=>submit("review")}>Review announcement</button>
      </div>
    </section>}
    <div role="status">{message}</div>
  </details>;
}
