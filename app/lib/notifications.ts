import { writeAuditLog } from "@/app/lib/audit";
import { connectDB } from "@/app/lib/mongodb";
import Membership from "@/app/models/Membership";
import Notification from "@/app/models/Notification";

export type NotificationChannel = "email" | "whatsapp" | "in_app";

export type NotificationPayload = {
  userId: string;
  societyId: string;
  type: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  channels?: NotificationChannel[];
  idempotencyKey?: string;
};

export type NotificationResult = {
  ok: boolean;
  notificationId?: string;
  channels: Record<NotificationChannel, { sent: boolean; error?: string }>;
};

async function sendEmail(_userId: string, _title: string, _message: string): Promise<{ sent: boolean; error?: string }> {
  void _userId;
  void _title;
  void _message;
  try {
    const emailProvider = process.env.EMAIL_PROVIDER || "console";
    
    if (emailProvider === "console") {
      return { sent: false, error: "Email delivery is not configured." };
    }
    
    if (emailProvider === "sendgrid") {
      const apiKey = process.env.SENDGRID_API_KEY;
      const fromEmail = process.env.SENDGRID_FROM_EMAIL;
      if (!apiKey || !fromEmail) {
        return { sent: false, error: "SendGrid configuration missing" };
      }
      return { sent: false, error: "SendGrid delivery adapter is not implemented." };
    }
    
    return { sent: false, error: `Unknown email provider: ${emailProvider}` };
  } catch (error) {
    return { sent: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

/** Account email used by security workflows that do not have a society. */
export async function sendAccountEmail(email: string, title: string, message: string) {
  return sendEmail(email, title, message);
}

async function sendWhatsApp(_userId: string, _title: string, _message: string): Promise<{ sent: boolean; error?: string }> {
  void _userId;
  void _title;
  void _message;
  try {
    const provider = process.env.WHATSAPP_PROVIDER || "console";
    
    if (provider === "console") {
      return { sent: false, error: "WhatsApp delivery is not configured." };
    }
    
    if (provider === "twilio") {
      const accountSid = process.env.TWILIO_ACCOUNT_SID;
      const authToken = process.env.TWILIO_AUTH_TOKEN;
      const fromNumber = process.env.TWILIO_WHATSAPP_FROM;
      if (!accountSid || !authToken || !fromNumber) {
        return { sent: false, error: "Twilio configuration missing" };
      }
      return { sent: false, error: "Twilio WhatsApp delivery adapter is not implemented." };
    }
    
    return { sent: false, error: `Unknown WhatsApp provider: ${provider}` };
  } catch (error) {
    return { sent: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

async function sendInApp(userId: string, societyId: string, payload: NotificationPayload): Promise<{ sent: boolean; error?: string; notificationId?: string }> {
  try {
    await connectDB();
    
    const notification = await Notification.create({
      userId,
      societyId,
      type: payload.type,
      title: payload.title,
      message: payload.message,
      metadata: payload.metadata,
      idempotencyKey: payload.idempotencyKey,
      read: false,
    });
    
    return { sent: true, notificationId: String(notification._id) };
  } catch (error) {
    return { sent: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

export async function notifyUserBestEffort(payload: NotificationPayload): Promise<NotificationResult> {
  const channels = payload.channels ?? ["in_app", "email"];
  const idempotencyKey = payload.idempotencyKey ?? `notify:${payload.userId}:${payload.type}:${Date.now()}`;
  
  await connectDB();
  
  const existing = await Notification.findOne({ idempotencyKey }).lean();
  if (existing) {
    return {
      ok: true,
      notificationId: String(existing._id),
      channels: {
        email: { sent: false, error: "Duplicate suppressed" },
        whatsapp: { sent: false, error: "Duplicate suppressed" },
        in_app: { sent: false, error: "Duplicate suppressed" },
      },
    };
  }
  
  const results: Record<NotificationChannel, { sent: boolean; error?: string }> = {
    email: { sent: false },
    whatsapp: { sent: false },
    in_app: { sent: false },
  };
  
  let notificationId: string | undefined;
  
  if (channels.includes("in_app")) {
    const result = await sendInApp(payload.userId, payload.societyId, { ...payload, idempotencyKey });
    results.in_app = result;
    if (result.notificationId) notificationId = result.notificationId;
  }
  
  if (channels.includes("email")) {
    results.email = await sendEmail(payload.userId, payload.title, payload.message);
  }
  
  if (channels.includes("whatsapp")) {
    results.whatsapp = await sendWhatsApp(payload.userId, payload.title, payload.message);
  }
  
  const ok = results.in_app.sent || results.email.sent || results.whatsapp.sent;
  
  await writeAuditLog({
    societyId: payload.societyId,
    // AuditLog.actorId is an ObjectId. Use the notified account as the
    // technical actor for system-generated notifications rather than writing
    // an invalid sentinel value.
    actorId: payload.userId,
    action: "notification.sent",
    entityType: "Notification",
    entityId: notificationId ?? idempotencyKey,
    after: {
      type: payload.type,
      userId: payload.userId,
      channels: Object.fromEntries(
        Object.entries(results).map(([k, v]) => [k, { sent: v.sent, error: v.error }])
      ),
    },
    reason: payload.message,
  });
  
  return { ok, notificationId, channels: results };
}

export async function getUserNotifications(userId: string, societyId: string, options?: { unreadOnly?: boolean; limit?: number }) {
  await connectDB();
  
  const filter: Record<string, unknown> = { userId, societyId };
  if (options?.unreadOnly) filter.read = false;
  
  const notifications = await Notification.find(filter)
    .sort({ createdAt: -1 })
    .limit(options?.limit ?? 50)
    .lean();
  
  return notifications;
}

export async function markNotificationRead(notificationId: string, userId: string) {
  await connectDB();
  
  const result = await Notification.updateOne(
    { _id: notificationId, userId },
    { $set: { read: true, readAt: new Date() } }
  );
  
  return result.modifiedCount === 1;
}

/**
 * Notifies every active committee reviewer (optionally excluding one user,
 * e.g. the requester). Best-effort: failures never fail the caller's request.
 */
export async function notifySocietyAdminsBestEffort(input: {
  societyId: string;
  excludeUserId?: string;
  type: string;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  idempotencyKeyFor?: (adminUserId: string) => string;
}): Promise<void> {
  try {
    await connectDB();
    const adminIds = await Membership.find({
      societyId: input.societyId,
      role: { $in: ["owner", "admin", "chairman", "secretary", "treasurer"] },
      status: "active",
    }).distinct("userId");
    for (const rawAdminId of adminIds) {
      const adminUserId = String(rawAdminId);
      if (adminUserId === input.excludeUserId) continue;
      await notifyUserBestEffort({
        userId: adminUserId,
        societyId: input.societyId,
        type: input.type,
        title: input.title,
        message: input.message,
        metadata: input.metadata,
        idempotencyKey: input.idempotencyKeyFor?.(adminUserId),
      }).catch(() => undefined);
    }
  } catch {
    // Notifications are best-effort and must never break the main workflow.
  }
}
