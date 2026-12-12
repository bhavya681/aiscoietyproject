"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check } from "lucide-react";
import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";
import { getNotificationLink } from "@/app/lib/notificationLinks";

type NotificationItem = {
  _id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

/**
 * Navbar bell: unread badge + dropdown of the signed-in user's notifications
 * for the active society. Clicking an item marks it read and navigates to
 * its linked page (e.g. society admins land on the flat-request approval
 * queue, residents on their invoice).
 */
export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ notifications: NotificationItem[] }>("/notifications?limit=20");
      setNotifications(data.notifications ?? []);
    } catch {
      // No active society / transient failure: keep the bell quiet.
    }
  }, []);

  useEffect(() => {
    const kickoff = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), 30000);
    return () => {
      window.clearTimeout(kickoff);
      window.clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const refresh = window.setTimeout(() => void load(), 0);
    function onPointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(refresh);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, load]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  async function markRead(id: string) {
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
    try {
      await apiFetch(`/notifications/${id}`, { method: "PATCH" });
    } catch {
      // Optimistic update stands; a later refresh reconciles.
    }
  }

  async function handleOpen(notification: NotificationItem) {
    if (!notification.read) await markRead(notification._id);
    setOpen(false);
    const link = getNotificationLink(notification);
    if (link) router.push(link);
  }

  async function handleMarkAllRead() {
    const unread = notifications.filter((n) => !n.read);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    await Promise.all(unread.map((n) => apiFetch(`/notifications/${n._id}`, { method: "PATCH" }).catch(() => undefined)));
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        className="relative flex h-9 w-9 items-center justify-center rounded-[10px] border border-border/80 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-semibold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
            <p className="text-sm font-semibold text-foreground">
              Notifications
              {unreadCount > 0 && <span className="ml-2 text-xs font-medium text-primary">{unreadCount} unread</span>}
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <Check className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[64vh] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-muted-foreground">No notifications yet.</p>
            ) : (
              notifications.map((notification) => {
                const link = getNotificationLink(notification);
                return (
                  <button
                    key={notification._id}
                    type="button"
                    onClick={() => void handleOpen(notification)}
                    className={`block w-full border-b border-border/50 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-muted/60 ${!notification.read ? "bg-accent/60" : ""}`}
                  >
                    <span className="flex items-start justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                        {!notification.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                        {notification.title}
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground">{formatDateTime(notification.createdAt)}</span>
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{notification.message}</span>
                    {link && <span className="mt-1 block text-[11px] font-medium text-primary">Tap to open →</span>}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
