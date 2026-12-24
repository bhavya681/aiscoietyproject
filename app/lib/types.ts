/**
 * Shared client-side response shapes.
 *
 * These mirror what the API routes return. They are intentionally small: the
 * frontend only needs the fields it renders.
 */

export type Role = "admin" | "resident";

export type MaintenanceStatus = "pending" | "paid" | "overdue";

export type MembershipRole =
  | "owner"
  | "admin"
  | "chairman"
  | "secretary"
  | "treasurer"
  | "accountant"
  | "internal_auditor"
  | "external_auditor"
  | "watchman"
  | "resident";

/** Committee roles that use the full society-administration workspace. */
export const SOCIETY_COMMITTEE_ROLES = [
  "owner",
  "admin",
  "chairman",
  "secretary",
  "treasurer",
] as const satisfies readonly MembershipRole[];

export type SocietySummary = {
  _id: string;
  name: string;
  slug: string;
  role: MembershipRole;
  flat?: string;
  status?: "active" | "invited";
};

export type SocietyMember = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  flat: string;
  role: MembershipRole;
  joinedAt?: string;
};

export type Profile = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  role: Role;
  platformAdmin?: boolean;
  activeSocietyId?: string | null;
  activeSociety?: SocietySummary | null;
  societies?: SocietySummary[];
  createdAt?: string;
};

export function canUseSocietySecurity(role?: MembershipRole | null): boolean {
  return [
    "owner",
    "admin",
    "chairman",
    "secretary",
    "treasurer",
    "accountant",
    "internal_auditor",
    "external_auditor",
    "watchman",
  ].includes(role ?? "");
}

export function canManageSocietySecurity(role?: MembershipRole | null): boolean {
  return SOCIETY_COMMITTEE_ROLES.includes(role as (typeof SOCIETY_COMMITTEE_ROLES)[number]);
}

export function canUseSocietyWorkspace(role?: MembershipRole | null): boolean {
  return role !== undefined && role !== null && role !== "resident";
}

export function canApproveSocietyPayments(role?: MembershipRole | null): boolean {
  return ["owner", "admin", "chairman", "secretary", "treasurer"].includes(role ?? "");
}

export function canViewSocietyFinancials(role?: MembershipRole | null): boolean {
  return [
    "owner",
    "admin",
    "chairman",
    "secretary",
    "treasurer",
    "accountant",
    "internal_auditor",
    "external_auditor",
  ].includes(role ?? "");
}

export type MaintenanceRecord = {
  _id: string;
  userId: string;
  monthlyAmount: number;
  pendingAmount: number;
  dueDate: string;
  status: MaintenanceStatus;
  paidAt?: string | null;
  paymentMethod?: string | null;
  createdAt?: string;
  /** Flat this maintenance belongs to (populated when viewing all flats). */
  flatId?: string | null;
  flatNumber?: string | null;
  buildingName?: string | null;
  wingName?: string | null;
};

export type Invoice = {
  _id: string;
  invoiceNumber: string;
  amount: number;
  issueDate: string;
  dueDate: string;
  status: "unpaid" | "paid" | "overdue";
};

export type ProfileResponse = {
  profile: Profile;
};

export type SocietiesResponse = {
  societies: SocietySummary[];
  activeSocietyId: string | null;
};

export type SocietyMembersResponse = {
  members: SocietyMember[];
  inviteCode: string;
};

export type PendingResponse = {
  totalPending: number;
  monthlyAmount: number;
  nextDueDate: string | null;
  maintenance: MaintenanceRecord[];
};

export type HistoryResponse = {
  history: MaintenanceRecord[];
};

export type InvoiceResponse = {
  invoice: Invoice | null;
  maintenance: MaintenanceRecord;
};

export type PaymentResponse = {
  amount?: number;
  transactionId?: string;
  pending?: boolean;
  replayed?: boolean;
  paymentRequest?: { _id?: string; amountPaise?: number; paymentMethod?: string; status?: string };
};

export type ChatConfirmation = {
  id: string;
  type: "pay" | "delete";
  amount: number;
  maintenanceId: string;
};

export type ChatToolCall = {
  name: string;
  status: "success" | "error" | "unauthorized" | "unknown";
};

export type ChatReport = {
  id?: string;
  reportType: string;
  title: string;
  filename: string;
  downloadPath: string;
  generatedAt: string;
  periodLabel?: string;
  societyName: string;
  rowCount: number;
  summary?: { label: string; value: string }[];
  notes?: string | null;
};

export type ChatResponse = {
  message: string;
  /** OpenUI Lang program rendered as dynamic UI by the client. */
  ui?: string | null;
  toolCalls: ChatToolCall[];
  source: "rag" | "tool" | "both" | "none";
  confirmation: ChatConfirmation | null;
  report?: ChatReport | null;
};

export function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatDateTime(value?: string | null): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDate(value?: string | Date | null): string {
  if (!value) {
    return "";
  }

  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
