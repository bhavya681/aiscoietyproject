/**
 * Client-safe mapping from a notification to the page it belongs to.
 * Clicking a notification navigates to this link (and marks it read).
 * Kept free of server imports so it can be used in client components.
 */

export type LinkableNotification = {
  type: string;
  metadata?: Record<string, unknown> | null;
};

/** Deep link to the admin approval queue, highlighting one request. */
export function flatAssociationRequestLink(associationId: string): string {
  return `/society-management?tab=requests&associationId=${encodeURIComponent(associationId)}`;
}

export function getNotificationLink(notification: LinkableNotification): string | null {
  const metadata = notification.metadata ?? {};

  const explicit = typeof metadata.link === "string" ? metadata.link.trim() : "";
  if (explicit.startsWith("/") && !explicit.startsWith("//")) return explicit;

  const associationId =
    typeof metadata.associationId === "string" ? metadata.associationId : "";

  switch (notification.type) {
    case "flat_association.requested":
      return associationId
        ? flatAssociationRequestLink(associationId)
        : "/society-management?tab=requests";
    case "flat_association.approved":
    case "flat_association.rejected":
      return "/my-flats";
    case "society_admin.transfer_completed":
      return "/society-management";
    case "role_application.submitted":
      return "/role-requests";
    case "role_application.approved":
    case "role_application.rejected":
    case "role_application.revoked":
      return "/role-applications";
    case "bill.generated":
    case "maintenance.bill_issued": {
      const billId = typeof metadata.billId === "string" ? metadata.billId : "";
      return billId ? `/maintenance/invoice/${billId}` : "/maintenance";
    }
    case "reminder_due_soon":
    case "reminder_overdue":
      return "/maintenance";
    default:
      return null;
  }
}
