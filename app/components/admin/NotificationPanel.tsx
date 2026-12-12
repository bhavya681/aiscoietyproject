"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Check } from "lucide-react";
import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";
import { getNotificationLink } from "@/app/lib/notificationLinks";
import EmptyState from "@/app/components/ui/EmptyState";
import { TableSkeleton } from "@/app/components/ui/LoadingSkeleton";

type Notification = {
  _id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
};

type NotificationsResponse = {
  success: boolean;
  notifications: Notification[];
  message: string;
};

export default function NotificationPanel() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setError("");
      setLoaded(false);

      try {
        const data = await apiFetch<NotificationsResponse>(
          `/notifications?unreadOnly=${showUnreadOnly}`
        );

        if (cancelled) return;

        setNotifications(data.notifications);
        setUnreadCount(data.notifications.filter((n) => !n.read).length);
        setLoaded(true);
      } catch (caught) {
        if (!cancelled) {
          setNotifications([]);
          setError(caught instanceof Error ? caught.message : "Could not load notifications.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();

    return () => { cancelled = true; };
  }, [showUnreadOnly]);

  async function handleMarkRead(notificationId: string) {
    try {
      await apiFetch(`/notifications/${notificationId}`, { method: "PATCH" });
      setNotifications((prev) =>
        prev.map((n) => (n._id === notificationId ? { ...n, read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  }

  async function handleOpen(notification: Notification) {
    if (!notification.read) await handleMarkRead(notification._id);
    const link = getNotificationLink(notification);
    if (link) router.push(link);
  }

  async function handleMarkAllRead() {
    try {
      await Promise.all(
        notifications.filter((n) => !n.read).map((n) =>
          apiFetch(`/notifications/${n._id}`, { method: "PATCH" })
        )
      );
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-card">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-medium text-foreground">Notifications</h2>
          {unreadCount > 0 && (
            <span className="rounded-full bg-primary/10 text-primary text-[10px] font-medium px-2 py-0.5">
              {unreadCount} unread
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={showUnreadOnly}
              onChange={(e) => setShowUnreadOnly(e.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Unread only
          </label>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="h-8 rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Check className="h-3.5 w-3.5 mr-1" />
              Mark all read
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="border-b border-destructive/20 bg-destructive/[0.06] px-5 py-3 text-xs text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : loaded && notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No notifications"
          description={showUnreadOnly ? "You're all caught up!" : "Notifications will appear here."}
        />
      ) : (
        <div className="rounded-2xl border border-border/80 bg-card shadow-card divide-y divide-border/60">
          {notifications.map((notification) => {
            const link = getNotificationLink(notification);
            return (
            <div
              key={notification._id}
              onClick={link ? () => void handleOpen(notification) : undefined}
              className={`flex items-start gap-3 p-4 transition-colors ${
                !notification.read ? "bg-accent" : "hover:bg-muted/25"
              } ${link ? "cursor-pointer" : ""}`}
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-foreground">{notification.title}</p>
                    {!notification.read && (
                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground shrink-0">
                    {formatDateTime(notification.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{notification.message}</p>
                {link && <p className="mt-1 text-[11px] font-medium text-primary">Tap to open →</p>}
              </div>
              {!notification.read && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    void handleMarkRead(notification._id);
                  }}
                  aria-label="Mark as read"
                  className="shrink-0 h-8 w-8 flex items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Check className="h-4 w-4" />
                </button>
              )}
            </div>
            );
          })}
        </div>
      )}
    </section>
  );
}