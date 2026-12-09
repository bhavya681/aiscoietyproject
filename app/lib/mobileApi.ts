/**
 * Mobile API client for the society management platform.
 *
 * Designed for React Native / Expo / any native client that cannot rely on
 * httpOnly cookies. Auth is carried as `Authorization: Bearer <token>` and the
 * `x-client-platform: mobile` header tells login to return the token in the
 * body instead of only in a cookie.
 *
 * Every response follows the server envelope:
 *   { success: true, ...data, message }   (2xx)
 *   { success: false, message }            (4xx/5xx)
 *
 * Money values are in paise (1/100 of ₹). Dates are ISO strings.
 */

export type ApiError = {
  success: false;
  message: string;
};

export type ApiResponse<T> = {
  success: true;
  message: string;
} & T;

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "";

class MobileApiError extends Error {
  constructor(public message: string, public status: number) {
    super(message);
    this.name = "MobileApiError";
  }
}

let authToken: string | null = null;

/**
 * Set the bearer token (call after login, e.g. from AsyncStorage).
 */
export function setAuthToken(token: string | null) {
  authToken = token;
}

/**
 * Get the current bearer token.
 */
export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    query?: Record<string, string | number | boolean | undefined>;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const { method = "GET", body, query, headers } = opts;

  const url = new URL(`${API_BASE}${path}`);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) {
        url.searchParams.append(key, String(value));
      }
    }
  }

  const fetchHeaders: Record<string, string> = {
    "x-client-platform": "mobile",
    ...headers,
  };

  if (body && method !== "GET") {
    fetchHeaders["Content-Type"] = "application/json";
  }

  if (authToken) {
    fetchHeaders["Authorization"] = `Bearer ${authToken}`;
  }

  const res = await fetch(url.toString(), {
    method,
    headers: fetchHeaders,
    ...(body && method !== "GET" ? { body: JSON.stringify(body) } : {}),
  });

  const data = (await res.json()) as
    | { success: true; message: string } & Record<string, unknown>
    | { success: false; message: string };

  if (!res.ok) {
    throw new MobileApiError(
      data?.message ?? "Request failed.",
      res.status
    );
  }

  if (!data || data.success !== true) {
    throw new MobileApiError(
      data?.message ?? "Unexpected response.",
      res.status
    );
  }

  return data as unknown as T;
}

/* ========================================================================
 * Auth
 * ======================================================================== */

export type LoginInput = {
  email: string;
  password: string;
};

export type LoginResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    activeSocietyId: string | null;
    activeSociety: unknown;
    societies: unknown[];
  };
  token?: string;
};

export async function login(input: LoginInput): Promise<LoginResponse> {
  const data = await request<LoginResponse & { token?: string }>("/api/users/login", {
    method: "POST",
    body: input,
  });

  if (data.token) {
    setAuthToken(data.token);
  }

  return data;
}

export async function logout(): Promise<{ message: string }> {
  const data = await request<{ message: string }>("/api/users/logout", {
    method: "POST",
  });
  setAuthToken(null);
  return data;
}

/* Multi-building society and flat assignments */

export type SocietyHierarchy = {
  _id: string;
  name: string;
  active: boolean;
  wings: { _id: string; name: string; flats: { _id: string; number: string; bhkType: string; status: string }[] }[];
};

export async function getSocietyHierarchy() {
  return request<{ hierarchy: SocietyHierarchy[] }>("/api/society-structure");
}

export async function getMyFlats() {
  return request<{ flats: unknown[]; associations?: unknown[]; bills: unknown[]; maintenance: unknown[] }>("/api/my-flats");
}

export async function selectActiveFlat(flatId: string) {
  return request<{ activeFlatId: string }>("/api/my-flats/active", { method: "POST", body: { flatId } });
}

export async function submitFlatAssociation(flatId: string, relationship: "owner" | "tenant" | "family_member" | "authorized_occupant") {
  return request("/api/flat-associations", { method: "POST", body: { flatId, relationship } });
}

export async function getFlatAssociationRequests() {
  return request<{ associations: unknown[] }>("/api/flat-associations");
}

export async function requestPasswordReset(email: string) {
  return request("/api/users/reset-password", { method: "POST", body: { email } });
}

export type SignupInput = {
  name: string;
  email: string;
  password: string;
  phone: string;
  address: string;
  societyMode: "create" | "join";
  societyName?: string;
  inviteCode?: string;
};

export type SignupResponse = {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string;
    address: string;
    role: string;
  };
  society: { name: string; role: string } | null;
};

export async function signup(input: SignupInput): Promise<SignupResponse> {
  return request<SignupResponse>("/api/users/signup", {
    method: "POST",
    body: input,
  });
}

export type ProfileResponse = {
  profile: {
    _id: string;
    name: string;
    email: string;
    phone?: string;
    address?: string;
    role: string;
    activeSocietyId: string | null;
    activeSociety: unknown;
    societies: unknown[];
  };
};

export async function getProfile(): Promise<ProfileResponse> {
  return request<ProfileResponse>("/api/users/profile");
}

export type UpdateProfileInput = {
  name?: string;
  phone?: string;
  address?: string;
};

export async function updateProfile(input: UpdateProfileInput) {
  return request<{ user: unknown; message: string }>("/api/users/update", {
    method: "PUT",
    body: input,
  });
}

export async function resetPassword({
  currentPassword,
  newPassword,
}: {
  currentPassword: string;
  newPassword: string;
}) {
  return request<{ message: string }>("/api/users/reset-password", {
    method: "PUT",
    body: { currentPassword, newPassword },
  });
}

/* ========================================================================
 * Societies
 * ======================================================================== */

export type SocietySummary = {
  _id: string;
  name: string;
  slug: string;
  role: string;
  flat: string;
};

export type SocietiesResponse = {
  societies: SocietySummary[];
  activeSocietyId: string | null;
};

export async function getSocieties(): Promise<SocietiesResponse> {
  return request<SocietiesResponse>("/api/societies");
}

export type CreateSocietyInput = {
  name: string;
  address?: string;
};

export async function createSociety(input: CreateSocietyInput) {
  return request("/api/societies", {
    method: "POST",
    body: input,
  });
}

export type CurrentSocietyResponse = {
  society: {
    _id: string;
    name: string;
    slug: string;
    inviteCode: string;
    address: string;
    monthlyMaintenance: number;
    role: string;
    flat: string;
  };
  canManage: boolean;
};

export async function getCurrentSociety(): Promise<CurrentSocietyResponse> {
  return request<CurrentSocietyResponse>("/api/societies/current");
}

export type JoinSocietyInput = { inviteCode: string };

export async function joinSociety(input: JoinSocietyInput) {
  return request("/api/societies/join", {
    method: "POST",
    body: input,
  });
}

export type SwitchSocietyInput = { societyId: string };

export async function switchSociety(input: SwitchSocietyInput) {
  return request("/api/societies/switch", {
    method: "POST",
    body: input,
  });
}

export type Member = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  flat: string;
  role: "owner" | "admin" | "resident";
  joinedAt?: string;
};

export type MembersResponse = {
  members: Member[];
  inviteCode: string;
};

export async function getMembers(): Promise<MembersResponse> {
  return request<MembersResponse>("/api/societies/members");
}

export type AddMemberInput = {
  email: string;
  role?: "owner" | "admin" | "resident";
  flat?: string;
};

export async function addMember(input: AddMemberInput) {
  return request("/api/societies/members", {
    method: "POST",
    body: input,
  });
}

export async function lookupMember(email: string) {
  return request<{ user: { _id: string; name: string; email: string; phone: string; address: string; alreadyMember: boolean } | null }>(
    `/api/societies/members/lookup?email=${encodeURIComponent(email)}`
  );
}

export type UpdateMemberInput = {
  role?: "owner" | "admin" | "resident";
  flat?: string;
};

export async function updateMember(userId: string, input: UpdateMemberInput) {
  return request(`/api/societies/members/${userId}`, {
    method: "PATCH",
    body: input,
  });
}

export async function removeMember(userId: string) {
  return request(`/api/societies/members/${userId}`, {
    method: "DELETE",
  });
}

/* ========================================================================
 * Billing
 * ======================================================================== */

export type Bill = {
  _id: string;
  billNumber: string;
  billingPeriod: string;
  dueDate: string;
  status: string;
  principalPaise: number;
  paidPrincipalPaise: number;
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  penaltyPaise: number;
  paidPenaltyPaise: number;
  waivedPenaltyPaise: number;
  totalPayablePaise: number;
  outstandingPaise: number;
  userId: string | null;
  flat: string;
};

export type BillsResponse = {
  bills: Bill[];
  total?: number;
  page?: number;
  limit?: number;
};

export type ListBillsInput = {
  all?: boolean;
  page?: number;
  limit?: number;
  billingPeriod?: string;
  status?: string;
  userId?: string;
};

export async function listBills(input: ListBillsInput = {}): Promise<BillsResponse> {
  return request<BillsResponse>("/api/billing", {
    query: {
      ...(input.all ? { all: "1" } : {}),
      ...(input.page !== undefined ? { page: input.page } : {}),
      ...(input.limit !== undefined ? { limit: input.limit } : {}),
      ...(input.billingPeriod ? { billingPeriod: input.billingPeriod } : {}),
      ...(input.status ? { status: input.status } : {}),
      ...(input.userId ? { userId: input.userId } : {}),
    },
  });
}

export async function getBill(billId: string): Promise<{ bill: Bill }> {
  return request<{ bill: Bill }>(`/api/billing/${billId}`);
}

export type UpdateBillInput = {
  amount?: number;
  dueDate?: string;
  reason?: string;
  status?: string;
};

export async function updateBill(billId: string, input: UpdateBillInput) {
  return request<{ bill: Bill; scope: string; monthWindowMonths: number }>(
    `/api/billing/${billId}`,
    { method: "PATCH", body: input }
  );
}

export type GenerateBillInput = {
  billingPeriod: string;
  amount: number;
  dueDate: string;
  userIds?: string[];
  memberIds?: string[];
  preview?: boolean;
  reason?: string;
  societyLevel?: boolean;
};

export async function generateBills(input: GenerateBillInput) {
  return request("/api/billing/generate", {
    method: "POST",
    body: input,
  });
}

/* Interest */

export type InterestCalculateInput = {
  billId: string;
  asOfDate: string;
  recalculate?: boolean;
  reason?: string;
};

export async function calculateInterest(input: InterestCalculateInput) {
  return request("/api/billing/interest/calculate", {
    method: "POST",
    body: input,
  });
}

export type InterestPreviewInput = {
  billId: string;
  asOfDate: string;
};

export async function previewInterest(input: InterestPreviewInput) {
  return request("/api/billing/interest/preview", {
    method: "POST",
    body: input,
  });
}

export type InterestConfig = {
  _id: string;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  annualRateBasisPoints: number;
  gracePeriodDays: number;
  dayCountConvention: string;
  roundingPolicy: string;
  description: string;
  createdBy: string;
  createdAt: string;
};

export async function getInterestConfigs() {
  return request<{ configurations: InterestConfig[] }>(
    "/api/billing/interest/config"
  );
}

export type CreateInterestConfigInput = {
  annualRatePercent: number;
  effectiveFrom: string;
  effectiveTo?: string;
  gracePeriodDays: number;
  dayCountConvention: string;
  roundingPolicy: string;
  description: string;
  reason: string;
};

export async function createInterestConfig(input: CreateInterestConfigInput) {
  return request("/api/billing/interest/config", {
    method: "POST",
    body: input,
  });
}

export async function getInterestHistory({
  billId,
  page,
  limit,
}: {
  billId: string;
  page?: number;
  limit?: number;
}) {
  return request(`/api/billing/interest/history?billId=${billId}&page=${page ?? 1}&limit=${limit ?? 50}`);
}

export type InterestReverseInput = {
  allocationId: string;
  reason: string;
};

export async function reverseInterestPayment(input: InterestReverseInput) {
  return request("/api/billing/interest/reversal", {
    method: "POST",
    body: input,
  });
}

export type InterestWaiveInput = {
  billId: string;
  amount: number;
  reason: string;
  calculationId?: string;
};

export async function waiveInterest(input: InterestWaiveInput) {
  return request("/api/billing/interest/waiver", {
    method: "POST",
    body: input,
  });
}

/* Penalty */

export type PenaltyApplyInput = {
  billId: string;
  asOfDate: string;
  reason?: string;
};

export async function applyPenalty(input: PenaltyApplyInput) {
  return request("/api/billing/penalty/apply", {
    method: "POST",
    body: input,
  });
}

export type PenaltyAdjustInput = {
  billId: string;
  newAmountPaise: number;
  reason: string;
};

export async function adjustPenalty(input: PenaltyAdjustInput) {
  return request("/api/billing/penalty/adjust", {
    method: "POST",
    body: input,
  });
}

export type PenaltyConfig = {
  _id: string;
  version: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  mode: "fixed" | "percent";
  fixedAmountPaise: number | null;
  percentBasisPoints: number | null;
  gracePeriodDays: number;
  description: string;
  reason: string;
  createdBy: string;
  createdAt: string;
};

export async function getPenaltyConfigs() {
  return request<{ configurations: PenaltyConfig[] }>(
    "/api/billing/penalty/config"
  );
}

export type CreatePenaltyConfigInput = {
  mode: "fixed" | "percent";
  fixedAmount?: number;
  percent?: string;
  effectiveFrom: string;
  effectiveTo?: string;
  gracePeriodDays: number;
  description: string;
  reason: string;
};

export async function createPenaltyConfig(input: CreatePenaltyConfigInput) {
  return request("/api/billing/penalty/config", {
    method: "POST",
    body: input,
  });
}

export type PenaltyWaiveInput = {
  billId: string;
  amountPaise: number;
  reason: string;
};

export async function waivePenalty(input: PenaltyWaiveInput) {
  return request("/api/billing/penalty/waive", {
    method: "POST",
    body: input,
  });
}

/* ========================================================================
 * Maintenance
 * ======================================================================== */

export type MaintenanceRecord = {
  _id: string;
  amount: number;
  pendingAmount: number;
  dueDate: string;
  status: "pending" | "paid" | "overdue";
  userId: { _id: string; name: string; email: string } | null;
};

export type MaintenanceResponse = {
  maintenance: MaintenanceRecord[];
  count: number;
  societyId: string;
  scope: string;
};

export type CreateMaintenanceInput = {
  userId?: string;
  memberIds?: string[];
  amount: number;
  dueDate: string;
  societyId?: string; // platform admin only
};

export async function getMaintenance(input: { all?: boolean; societyId?: string } = {}): Promise<MaintenanceResponse> {
  return request<MaintenanceResponse>("/api/admin/maintenance", {
    query: {
      ...(input.all ? { all: "true" } : {}),
      ...(input.societyId ? { societyId: input.societyId } : {}),
    },
  });
}

export async function createMaintenance(input: CreateMaintenanceInput) {
  return request("/api/admin/maintenance", {
    method: "POST",
    body: input,
  });
}

export type UpdateMaintenanceInput = {
  monthlyAmount?: number;
  pendingAmount?: number;
  dueDate?: string;
  status?: "pending" | "paid" | "overdue";
  paymentMethod?: string;
  amount?: number;
};

export async function updateMaintenance(
  maintenanceId: string,
  input: UpdateMaintenanceInput
) {
  return request<{ maintenance: MaintenanceRecord; scope: string; monthWindowMonths: number }>(
    `/api/admin/maintenance/${maintenanceId}`,
    { method: "PATCH", body: input }
  );
}

/* ========================================================================
 * Society Admin (web admin)
 * ======================================================================== */

export type AdminUser = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  flat: string;
  role: string;
  joinedAt?: string;
};

export type AdminUsersResponse = {
  members: AdminUser[];
  inviteCode: string;
};

export async function getAdminUsers(): Promise<AdminUsersResponse> {
  return request<AdminUsersResponse>("/api/admin/users");
}

export async function removeAdminUser(userId: string) {
  return request(`/api/admin/users/${userId}`, { method: "DELETE" });
}

export type UpdateMemberRoleInput = { role: "admin" | "resident" };

export async function updateMemberRole(
  userId: string,
  input: UpdateMemberRoleInput
) {
  return request(`/api/admin/users/${userId}/role`, {
    method: "PUT",
    body: input,
  });
}

export type ChartPoint = {
  period: string;
  billed: number;
  collected: number;
  outstanding: number;
};

export type ChartsResponse = {
  points: ChartPoint[];
  totals: { billed: number; collected: number; outstanding: number };
  positive: number;
  negative: number;
  incoming: number;
  outgoing: number;
};

export async function getAdminCharts(): Promise<ChartsResponse> {
  return request<ChartsResponse>("/api/admin/charts");
}

export type FinancialSummary = {
  incoming: {
    total: number;
    bills: number;
    maintenance: number;
    penalties: number;
    interest: number;
  };
  outgoing: {
    total: number;
    waivers: number;
    reversals: number;
    refunds: number;
  };
  net: number;
  monthlyData: {
    month: string;
    monthKey: string;
    incoming: number;
    outgoing: number;
    net: number;
  }[];
};

export async function getFinancialSummary(): Promise<FinancialSummary> {
  return request<FinancialSummary>("/api/admin/financial-summary");
}

export type AdminSummary = {
  members: number;
  maintenance: {
    total: number;
    open: number;
    outstandingPaise: number;
    invalidLegacyRows: string[];
  };
  bills: {
    total: number;
    billedPaise: number;
    collectedPaise: number;
    outstandingPaise: number;
    interestPaise: number;
    interestDuePaise: number;
    waivedInterestPaise: number;
  };
  auditLogs: number;
};

export async function getAdminSummary(): Promise<AdminSummary> {
  return request<AdminSummary>("/api/admin/summary");
}

export type MemberOutstanding = {
  _id: string;
  name: string;
  email: string;
  flat: string;
  totalOutstandingPaise: number;
  overdueCount: number;
  oldestDueDate: string | null;
};

export async function getMemberOutstanding(): Promise<{ members: MemberOutstanding[] }> {
  return request("/api/admin/reports/member-outstanding");
}

export async function getCollectionReport() {
  return request("/api/admin/reports/collection");
}

export type AgingBucket = {
  bucket: string;
  count: number;
  amountPaise: number;
};

export async function getAgingReport(): Promise<{ buckets: AgingBucket[] }> {
  return request("/api/admin/reports/aging");
}

export type AuditLog = {
  _id: string;
  societyId: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  reason: string;
  requestId: string;
  createdAt: string;
};

export async function getAuditLogs({
  action,
  entityType,
  actorId,
  page,
  limit,
}: {
  action?: string;
  entityType?: string;
  actorId?: string;
  page?: number;
  limit?: number;
} = {}) {
  return request<{ logs: AuditLog[]; total: number; page: number; limit: number }>(
    "/api/audit-logs",
    {
      query: {
        ...(action ? { action } : {}),
        ...(entityType ? { entityType } : {}),
        ...(actorId ? { actorId } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(limit !== undefined ? { limit } : {}),
      },
    }
  );
}

/* ========================================================================
 * Platform / Main Admin (cross-society)
 * ======================================================================== */

export type PlatformDashboard = {
  overview: {
    totalSocieties: number;
    totalUsers: number;
    activeMembers: number;
    totalBills: number;
    totalBilled: string;
    totalCollected: string;
    totalOutstanding: string;
    totalPayments: number;
    totalPaymentsAmount: string;
    interestCalculations: number;
    interestWaivers: number;
    interestDue: string;
    interestTotal: string;
    interestPaid: string;
    interestWaived: string;
    auditLogs: number;
    legacyMaintenance: { total: number; open: number };
  };
  usersByRole: Record<string, number>;
  societiesByStatus: { maintenance: string; count: number }[];
};

export async function getPlatformDashboard(): Promise<PlatformDashboard> {
  return request<PlatformDashboard>("/api/platform/dashboard");
}

export type PlatformSociety = {
  _id: string;
  name: string;
  slug: string;
  address: string;
  monthlyMaintenance: number;
  createdAt: string;
  owner: { _id: string; name: string; email: string } | null;
  memberCount: number;
  billCount: number;
  outstandingPaise: number;
  outstanding: string;
  paymentCount: number;
  paymentAmount: string;
};

export type PlatformSocietiesResponse = {
  societies: PlatformSociety[];
  total: number;
  page: number;
  limit: number;
};

export async function getPlatformSocieties({
  search,
  status,
  page,
  limit,
}: {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformSocietiesResponse> {
  return request<PlatformSocietiesResponse>("/api/platform/societies", {
    query: {
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

export type PlatformSocietyDetail = {
  society: {
    _id: string;
    name: string;
    slug: string;
    address: string;
    monthlyMaintenance: number;
    createdAt: string;
  };
  members: {
    _id: string;
    role: string;
    flat: string;
    joinedAt: string;
    user: { _id: string; name: string; email: string; phone: string };
  }[];
  summary: {
    memberCount: number;
    bills: {
      total: number;
      billed: string;
      collected: string;
      outstanding: string;
      interestTotal: string;
      interestPaid: string;
      interestWaived: string;
      interestDue: string;
    };
    payments: { total: number; amount: string };
    interestCalculations: { count: number; totalInterest: string };
    waivers: { count: number; totalWaived: string };
    interestConfigs: unknown[];
    auditLogsCount: number;
    maintenance: { total: number; open: number };
  };
};

export async function getPlatformSocietyDetail(societyId: string): Promise<PlatformSocietyDetail> {
  return request<PlatformSocietyDetail>(`/api/platform/societies/${societyId}`);
}

export type PlatformUser = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  role: string;
  platformAdmin: boolean;
  activeSocietyId: string | null;
  activeSociety: { _id: string; name: string; slug: string; role: string } | null;
  societies: {
    _id: string;
    name: string;
    slug: string;
    role: string;
    flat: string;
    status: string;
  }[];
  ownedSocieties: { _id: string; name: string; slug: string }[];
  adminSocieties: { _id: string; name: string; slug: string }[];
  createdAt: string;
};

export type PlatformUsersResponse = {
  users: PlatformUser[];
  total: number;
  page: number;
  limit: number;
};

export async function getPlatformUsers({
  search,
  role,
  platformAdmin,
  fromDate,
  toDate,
  page,
  limit,
}: {
  search?: string;
  role?: string;
  platformAdmin?: boolean;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformUsersResponse> {
  return request<PlatformUsersResponse>("/api/platform/users", {
    query: {
      ...(search ? { search } : {}),
      ...(role ? { role } : {}),
      ...(platformAdmin !== undefined ? { platformAdmin: platformAdmin ? "true" : "false" } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

export async function getPlatformUserDetail(userId: string) {
  return request(`/api/platform/users/${userId}`);
}

export type UpdatePlatformUserInput = {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  role?: "admin" | "resident";
  activeSocietyId?: string | null;
};

export async function updatePlatformUser(userId: string, input: UpdatePlatformUserInput) {
  return request(`/api/platform/users/${userId}`, {
    method: "PATCH",
    body: input,
  });
}

export type SetPlatformAdminInput = {
  platformAdmin: boolean;
  reason: string;
};

export async function setPlatformAdmin(userId: string, input: SetPlatformAdminInput) {
  return request(`/api/platform/users/${userId}/platform-admin`, {
    method: "PATCH",
    body: input,
  });
}

/* Financial Periods (platform) */

export type FinancialPeriod = {
  _id: string;
  societyId: string;
  financialYear: string;
  month: number;
  periodStart: string;
  periodEnd: string;
  status: string;
  lockedAt?: string;
  lockedBy?: string;
  lockReason?: string;
};

export type FinancialPeriodsResponse = {
  periods: FinancialPeriod[];
  total: number;
  page: number;
  limit: number;
};

export async function getFinancialPeriods({
  societyId,
  status,
  page,
  limit,
}: {
  societyId: string;
  status?: string;
  page?: number;
  limit?: number;
}): Promise<FinancialPeriodsResponse> {
  return request<FinancialPeriodsResponse>("/api/platform/financial-periods", {
    query: {
      societyId,
      ...(status ? { status } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

export type LockFinancialPeriodsInput = { societyId?: string };

export async function lockFinancialPeriods(input: LockFinancialPeriodsInput = {}) {
  return request("/api/platform/financial-periods", {
    method: "POST",
    body: input,
  });
}

/* Financial Period Overrides */

export type OverridePeriodInput = {
  societyId: string;
  periodId: string;
  action: "lock" | "unlock";
  reason: string;
};

export async function overrideFinancialPeriod(input: OverridePeriodInput) {
  return request("/api/platform/financial-periods/override", {
    method: "POST",
    body: input,
  });
}

export type OverrideRequestOperation =
  | "bill_generation"
  | "bill_modification"
  | "payment_recording"
  | "payment_reversal"
  | "interest_calculation"
  | "interest_waiver"
  | "penalty_application"
  | "penalty_waiver"
  | "balance_restoration"
  | "financial_correction";

export type CreateOverrideRequestInput = {
  financialPeriodId: string;
  operation: OverrideRequestOperation;
  reason: string;
  affectedRecordIds?: string[];
  maxUses?: number;
  expiresInHours?: number;
};

export async function createOverrideRequest(input: CreateOverrideRequestInput) {
  return request("/api/platform/financial-periods/override/request", {
    method: "POST",
    body: input,
  });
}

export type OverrideRequestItem = {
  _id: string;
  societyId: string;
  financialPeriodId: string;
  requestedBy: string;
  requestedOperation: string;
  reason: string;
  affectedRecords: string[];
  status: string;
  expiresAt: string;
  maxUses: number;
  useCount: number;
  createdAt: string;
};

export type OverrideRequestsResponse = {
  requests: OverrideRequestItem[];
  total: number;
  page: number;
  limit: number;
};

export async function getOverrideRequests({
  status,
  page,
  limit,
}: {
  status?: string;
  page?: number;
  limit?: number;
} = {}): Promise<OverrideRequestsResponse> {
  return request<OverrideRequestsResponse>(
    "/api/platform/financial-periods/override/request",
    {
      query: {
        ...(status ? { status } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(limit !== undefined ? { limit } : {}),
      },
    }
  );
}

export type ReviewOverrideInput = {
  requestId: string;
  action: "approve" | "reject";
  reason: string;
  maxUses?: number;
  expiresInHours?: number;
};

export async function reviewOverrideRequest(input: ReviewOverrideInput) {
  return request("/api/platform/financial-periods/override/review", {
    method: "POST",
    body: input,
  });
}

export type CheckOverrideInput = {
  financialPeriodId: string;
  operation: string;
  recordId?: string;
};

export async function checkOverride(input: CheckOverrideInput) {
  return request("/api/platform/financial-periods/override/check", {
    query: {
      financialPeriodId: input.financialPeriodId,
      operation: input.operation,
      ...(input.recordId ? { recordId: input.recordId } : {}),
    },
  });
}

export async function consumeOverride(input: CheckOverrideInput) {
  return request("/api/platform/financial-periods/override/check", {
    method: "POST",
    body: input,
  });
}

/* Payments (platform) */

export type PlatformPayment = {
  _id: string;
  society: { _id: string; name: string; slug: string } | null;
  user: { _id: string; name: string; email: string } | null;
  flat: string;
  amount: string;
  amountPaise: number;
  paymentMethod: string;
  verificationStatus: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  transactionId: string;
  billNumber: string;
  status: string;
  reversed: boolean;
  reversedAt: string | null;
  reversalReason: string;
  reversalReference: string;
  createdAt: string;
  paymentDate: string | null;
};

export type PlatformPaymentsResponse = {
  payments: PlatformPayment[];
  total: number;
  page: number;
  limit: number;
};

export async function getPlatformPayments({
  society,
  user,
  status,
  paymentMethod,
  reference,
  transactionId,
  fromDate,
  toDate,
  minAmount,
  maxAmount,
  page,
  limit,
}: {
  society?: string;
  user?: string;
  status?: string;
  paymentMethod?: string;
  reference?: string;
  transactionId?: string;
  fromDate?: string;
  toDate?: string;
  minAmount?: string;
  maxAmount?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformPaymentsResponse> {
  return request<PlatformPaymentsResponse>("/api/platform/payments", {
    query: {
      ...(society ? { society } : {}),
      ...(user ? { user } : {}),
      ...(status ? { status } : {}),
      ...(paymentMethod ? { paymentMethod } : {}),
      ...(reference ? { reference } : {}),
      ...(transactionId ? { transactionId } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(minAmount ? { minAmount } : {}),
      ...(maxAmount ? { maxAmount } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

export type VerifyPaymentInput = {
  verificationStatus: "verified" | "rejected";
  reason?: string;
};

export async function verifyPayment(paymentId: string, input: VerifyPaymentInput) {
  return request(`/api/platform/payments/${paymentId}/verify`, {
    method: "PATCH",
    body: input,
  });
}

/* Reversals (platform) */

export type PlatformReversal = {
  _id: string;
  society: { name: string; slug: string };
  allocation: { _id: string; principal: string; interest: string; total: string };
  payment: { _id: string; transactionId: string };
  bill: { _id: string; billNumber: string };
  user: { name: string; email: string };
  reversedAt: string | null;
  reversalReason: string;
  reversalReference: string;
  reversedBy: { name: string; email: string };
  createdAt: string;
};

export type PlatformReversalsResponse = {
  reversals: {
    list: PlatformReversal[];
    total: number;
    page: number;
    limit: number;
  };
};

export async function getPlatformReversals({
  society,
  payment,
  actor,
  fromDate,
  toDate,
  allocation,
  page,
  limit,
}: {
  society?: string;
  payment?: string;
  actor?: string;
  fromDate?: string;
  toDate?: string;
  allocation?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformReversalsResponse> {
  return request<PlatformReversalsResponse>("/api/platform/reversals", {
    query: {
      ...(society ? { society } : {}),
      ...(payment ? { payment } : {}),
      ...(actor ? { actor } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(allocation ? { allocation } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

/* Alerts (platform) */

export type PlatformAlert = {
  id: string;
  severity: "critical" | "warning" | "info";
  category: string;
  title: string;
  description: string;
  societyId?: string;
  societyName?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
  createdAt: string;
  acknowledged: boolean;
};

export type PlatformAlertsResponse = {
  alerts: {
    list: PlatformAlert[];
    total: number;
    page: number;
    limit: number;
  };
  summary: { critical: number; warning: number; info: number };
};

export async function getPlatformAlerts({
  severity,
  category,
  acknowledged,
  page,
  limit,
}: {
  severity?: string;
  category?: string;
  acknowledged?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformAlertsResponse> {
  return request<PlatformAlertsResponse>("/api/platform/alerts", {
    query: {
      ...(severity ? { severity } : {}),
      ...(category ? { category } : {}),
      ...(acknowledged !== undefined ? { acknowledged } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

/* Health (platform) */

export async function getPlatformHealth() {
  return request("/api/platform/health");
}

/* Audit (platform) */

export type PlatformAuditLog = {
  _id: string;
  society: { name: string; slug: string };
  actor: { name: string; email: string };
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
  reason: string;
  requestId: string;
  createdAt: string;
};

export type PlatformAuditResponse = {
  logs: {
    list: PlatformAuditLog[];
    total: number;
    page: number;
    limit: number;
  };
  filters: {
    actions: string[];
    entityTypes: string[];
    topActors: { actor: { name: string; email: string }; count: number }[];
  };
};

export async function getPlatformAudit({
  society,
  action,
  entityType,
  actor,
  entityId,
  fromDate,
  toDate,
  page,
  limit,
}: {
  society?: string;
  action?: string;
  entityType?: string;
  actor?: string;
  entityId?: string;
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformAuditResponse> {
  return request<PlatformAuditResponse>("/api/platform/audit", {
    query: {
      ...(society ? { society } : {}),
      ...(action ? { action } : {}),
      ...(entityType ? { entityType } : {}),
      ...(actor ? { actor } : {}),
      ...(entityId ? { entityId } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

/* Analytics (platform) */

export type PlatformAnalytics = {
  societyGrowth: { month: string; count: number }[];
  userGrowth: { month: string; count: number }[];
  collectionEfficiency: {
    totalBilled: string;
    totalCollected: string;
    totalOutstanding: string;
    collectionRate: string;
  };
  paymentSuccessRate: {
    total: number;
    successful: number;
    failed: number;
    pending: number;
    reversed: number;
    successRate: string;
  };
  overdueRatio: {
    overdueCount: number;
    totalCount: number;
    overdueAmount: string;
    totalOutstanding: string;
    overduePercentage: string;
  };
  interestTrends: { month: string; calculations: number; totalInterest: string }[];
  waiverTrends: { month: string; count: number; totalWaived: string }[];
  reversalTrends: { month: string; count: number; totalReversed: string }[];
  activeSocietiesTrend: unknown[];
  societyComparison: {
    _id: string;
    name: string;
    slug: string;
    memberCount: number;
    billCount: number;
    collected: string;
    outstanding: string;
  }[];
};

export async function getPlatformAnalytics({
  fromDate,
  toDate,
  society,
}: {
  fromDate?: string;
  toDate?: string;
  society?: string;
} = {}): Promise<PlatformAnalytics> {
  return request<PlatformAnalytics>("/api/platform/analytics", {
    query: {
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(society ? { society } : {}),
    },
  });
}

/* Waivers (platform) */

export type PlatformWaiver = {
  _id: string;
  society: { name: string; slug: string };
  bill: { _id: string; billNumber: string };
  user: { name: string; email: string };
  calculation: { _id: string; reference: string } | null;
  amount: string;
  amountPaise: number;
  reason: string;
  waiverReference: string;
  actor: { name: string; email: string };
  requestId: string;
  createdAt: string;
};

export type PlatformWaiversResponse = {
  summary: { totalWaivers: number; totalWaivedAmount: string };
  waivers: {
    list: PlatformWaiver[];
    total: number;
    page: number;
    limit: number;
  };
};

export async function getPlatformWaivers({
  society,
  status,
  fromDate,
  toDate,
  actor,
  page,
  limit,
}: {
  society?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  actor?: string;
  page?: number;
  limit?: number;
} = {}): Promise<PlatformWaiversResponse> {
  return request<PlatformWaiversResponse>("/api/platform/waivers", {
    query: {
      ...(society ? { society } : {}),
      ...(status ? { status } : {}),
      ...(fromDate ? { fromDate } : {}),
      ...(toDate ? { toDate } : {}),
      ...(actor ? { actor } : {}),
      ...(page !== undefined ? { page } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

/* Notifications */

export type Notification = {
  _id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
};

export async function getNotifications({ unreadOnly, limit }: { unreadOnly?: boolean; limit?: number } = {}) {
  return request("/api/notifications", {
    query: {
      ...(unreadOnly !== undefined ? { unreadOnly: unreadOnly ? "true" : "false" } : {}),
      ...(limit !== undefined ? { limit } : {}),
    },
  });
}

export async function markNotificationRead(notificationId: string) {
  return request(`/api/notifications/${notificationId}`, {
    method: "PATCH",
  });
}

/* Reports PDF */

export type ReportParams = {
  reportType: string;
  month?: string;
  from?: string;
  to?: string;
  userId?: string;
  paymentId?: string;
  title?: string;
  limit?: number;
};

export async function generateReportPdf(params: ReportParams): Promise<Blob> {
  const url = new URL(`${API_BASE}/api/reports/pdf`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.append(key, String(value));
    }
  }

  const res = await fetch(url.toString(), {
    headers: {
      "x-client-platform": "mobile",
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new MobileApiError(text || "Failed to generate report.", res.status);
  }

  return res.blob();
}

export { MobileApiError };
