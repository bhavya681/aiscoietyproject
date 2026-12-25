import type { MembershipRole } from "@/app/models/Membership";

export type RoleApplicationCatalogItem = {
  role: Exclude<MembershipRole, "owner" | "admin" | "resident">;
  label: string;
  description: string;
  responsibilities: string[];
  permissions: string[];
};

/**
 * Roles that a resident may request. Owner/admin are assigned only through
 * the existing ownership/admin-transfer workflows and are intentionally not
 * self-service application options.
 */
export const ROLE_APPLICATION_CATALOG: readonly RoleApplicationCatalogItem[] = [
  {
    role: "chairman",
    label: "Chairman",
    description: "Lead society governance and coordinate committee decisions.",
    responsibilities: ["Oversee society operations", "Coordinate committee decisions", "Represent the society"],
    permissions: ["Society administration", "Member and role approvals", "Billing and payment approvals", "Reports and security"],
  },
  {
    role: "secretary",
    label: "Secretary",
    description: "Coordinate records, notices, meetings and day-to-day administration.",
    responsibilities: ["Maintain society records", "Coordinate notices and meetings", "Support member administration"],
    permissions: ["Society administration", "Member and role approvals", "Billing and payment approvals", "Reports and security"],
  },
  {
    role: "treasurer",
    label: "Treasurer",
    description: "Manage society financial operations with committee oversight.",
    responsibilities: ["Review society finances", "Coordinate bills and collections", "Support payment approvals"],
    permissions: ["Society administration", "Member and role approvals", "Billing and payment approvals", "Reports and security"],
  },
  {
    role: "accountant",
    label: "Accountant",
    description: "Prepare financial records, bills and reconciliation data.",
    responsibilities: ["Prepare financial records", "Support bill reconciliation", "Maintain accounting reports"],
    permissions: ["Prepare financials", "View financials", "View security"],
  },
  {
    role: "internal_auditor",
    label: "Internal auditor",
    description: "Review society records and raise queries for internal controls.",
    responsibilities: ["Review financial records", "Raise audit queries", "Track control follow-ups"],
    permissions: ["View financials", "Audit financials", "Raise audit queries", "View security"],
  },
  {
    role: "external_auditor",
    label: "External auditor",
    description: "Perform an independent review of society financial information.",
    responsibilities: ["Review provided financial records", "Document audit findings", "Share independent observations"],
    permissions: ["View financials", "Audit financials", "Raise audit queries"],
  },
  {
    role: "watchman",
    label: "Watchman",
    description: "Support gate security, visitor handling and patrol duties.",
    responsibilities: ["Manage gate and visitor activity", "Complete assigned patrols", "Record security events"],
    permissions: ["Manage security", "View security"],
  },
];

export const ROLE_APPLICATION_REQUESTABLE_ROLES = ROLE_APPLICATION_CATALOG.map((item) => item.role);

export function roleApplicationLabel(role: string): string {
  return ROLE_APPLICATION_CATALOG.find((item) => item.role === role)?.label ?? role.replaceAll("_", " ");
}
