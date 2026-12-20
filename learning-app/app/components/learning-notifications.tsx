"use client";

import Link from "@/app/components/learning-link";
import { LearningIcon } from "@/app/components/learning-icon";
import { useState } from "react";
import { usePWA } from "@/app/components/pwa/PWAProvider";
import { syncLearningAppBadge } from "@/app/lib/learning/app-badge";

export type Notice = { id: string; kind: string; title: string; body: string; href: string | null; created_at: string; read_at: string | null };

export function LearningNotifications({ items, state, onClose, onMarkRead, unreadCount }: { items: Notice[]; state: "loading" | "ready" | "error"; onClose: () => void; onMarkRead: (id: string) => void; unreadCount: number }) {
  const { isIOS, isStandalone } = usePWA();
  const [requestingBadgePermission, setRequestingBadgePermission] = useState(false);
  const [badgePermission, setBadgePermission] = useState(() => typeof Notification === "undefined" ? null : Notification.permission);

  async function enableAppBadges() {
    setRequestingBadgePermission(true);
    try {
      const permission = await Notification.requestPermission();
      setBadgePermission(permission);
      if (permission === "granted" && state === "ready") await syncLearningAppBadge(unreadCount);
    } catch {
      setBadgePermission(Notification.permission);
    } finally {
      setRequestingBadgePermission(false);
    }
  }

  async function markRead(id: string) {
    const response = await fetch("/api/learning/notifications", { method: "PATCH", keepalive: true, credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }).catch(() => null);
    if (response?.ok) onMarkRead(id);
  }
  return <section className="dashboard-notifications-popover" aria-label="Growvelt notifications">
    <header><div><p>Notifications</p><span>Growvelt updates</span></div><button type="button" aria-label="Close notifications" onClick={onClose}><LearningIcon name="close" size={18} /></button></header>
    {isIOS && isStandalone && badgePermission === "default" && typeof navigator.setAppBadge === "function" && <button className="dashboard-enable-app-badges" type="button" disabled={requestingBadgePermission} onClick={() => void enableAppBadges()}>Enable app icon badges</button>}
    {state === "loading" && <div className="dashboard-notifications-empty"><p>Loading notifications…</p></div>}
    {state === "error" && <div className="dashboard-notifications-empty"><p>Notifications are unavailable right now. Try again later.</p></div>}
    {state === "ready" && !items.length && <div className="dashboard-notifications-empty"><span className="dashboard-notifications-empty-icon"><LearningIcon name="bell" size={28} /></span><h2>You&rsquo;re all caught up.</h2><p>Account and learning updates will appear here.</p></div>}
    {state === "ready" && items.length > 0 && <ul className="learning-notification-list">
      {items.map((item) => {
        const destination = item.href?.startsWith("/dashboard/") ? item.href : null;
        return <li className={item.read_at ? "" : "is-unread"} key={item.id}>
          <strong>{item.title}</strong>
          <p>{item.body}</p>
          <small>{new Date(item.created_at).toLocaleString()}</small>
          <div>
            {destination && <Link className="notice-target" href={destination}
              aria-label={"View details: " + item.title}
              onClick={() => {
                if (!item.read_at) void markRead(item.id);
                onClose();
              }}>View details</Link>}
            {!item.read_at && <button type="button" className={destination ? "notice-read" : "notice-target"}
              aria-label={"Mark as read: " + item.title} onClick={() => void markRead(item.id)}>Mark as read</button>}
          </div>
        </li>;
      })}
    </ul>}
  </section>;
}
