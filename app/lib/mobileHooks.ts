/**
 * React hooks wrapping the mobile API client.
 *
 * These use vanilla React state (useState/useEffect/useCallback) so no extra
 * dependencies are required. Import them only in client components
 * (`'use client'`).
 */

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";

import {
  login as apiLogin,
  logout as apiLogout,
  signup as apiSignup,
  getProfile as apiGetProfile,
  updateProfile as apiUpdateProfile,
  resetPassword as apiResetPassword,
  getSocieties as apiGetSocieties,
  createSociety as apiCreateSociety,
  getCurrentSociety as apiGetCurrentSociety,
  joinSociety as apiJoinSociety,
  switchSociety as apiSwitchSociety,
  getMembers as apiGetMembers,
  addMember as apiAddMember,
  lookupMember as apiLookupMember,
  updateMember as apiUpdateMember,
  removeMember as apiRemoveMember,
  listBills as apiListBills,
  getBill as apiGetBill,
  updateBill as apiUpdateBill,
  generateBills as apiGenerateBills,
  calculateInterest as apiCalculateInterest,
  previewInterest as apiPreviewInterest,
  getInterestConfigs as apiGetInterestConfigs,
  createInterestConfig as apiCreateInterestConfig,
  getInterestHistory as apiGetInterestHistory,
  reverseInterestPayment as apiReverseInterestPayment,
  waiveInterest as apiWaiveInterest,
  applyPenalty as apiApplyPenalty,
  adjustPenalty as apiAdjustPenalty,
  getPenaltyConfigs as apiGetPenaltyConfigs,
  createPenaltyConfig as apiCreatePenaltyConfig,
  waivePenalty as apiWaivePenalty,
  getMaintenance as apiGetMaintenance,
  createMaintenance as apiCreateMaintenance,
  updateMaintenance as apiUpdateMaintenance,
  getAdminUsers as apiGetAdminUsers,
  removeAdminUser as apiRemoveAdminUser,
  updateMemberRole as apiUpdateMemberRole,
  getAdminCharts as apiGetAdminCharts,
  getFinancialSummary as apiGetFinancialSummary,
  getAdminSummary as apiGetAdminSummary,
  getMemberOutstanding as apiGetMemberOutstanding,
  getCollectionReport as apiGetCollectionReport,
  getAgingReport as apiGetAgingReport,
  getAuditLogs as apiGetAuditLogs,
  getPlatformDashboard as apiGetPlatformDashboard,
  getPlatformSocieties as apiGetPlatformSocieties,
  getPlatformSocietyDetail as apiGetPlatformSocietyDetail,
  getPlatformUsers as apiGetPlatformUsers,
  getPlatformUserDetail as apiGetPlatformUserDetail,
  updatePlatformUser as apiUpdatePlatformUser,
  setPlatformAdmin as apiSetPlatformAdmin,
  getFinancialPeriods as apiGetFinancialPeriods,
  lockFinancialPeriods as apiLockFinancialPeriods,
  overrideFinancialPeriod as apiOverrideFinancialPeriod,
  createOverrideRequest as apiCreateOverrideRequest,
  getOverrideRequests as apiGetOverrideRequests,
  reviewOverrideRequest as apiReviewOverrideRequest,
  checkOverride as apiCheckOverride,
  consumeOverride as apiConsumeOverride,
  getPlatformPayments as apiGetPlatformPayments,
  verifyPayment as apiVerifyPayment,
  getPlatformReversals as apiGetPlatformReversals,
  getPlatformAlerts as apiGetPlatformAlerts,
  getPlatformHealth as apiGetPlatformHealth,
  getPlatformAudit as apiGetPlatformAudit,
  getPlatformAnalytics as apiGetPlatformAnalytics,
  getPlatformWaivers as apiGetPlatformWaivers,
  getNotifications as apiGetNotifications,
  markNotificationRead as apiMarkNotificationRead,
  generateReportPdf as apiGenerateReportPdf,
  setAuthToken,
  getAuthToken,
  type LoginInput,
  type SignupInput,
  type Bill,
  type MaintenanceRecord,
  type Member,
  type AdminUser,
  type ChartPoint,
  type FinancialSummary,
  type AdminSummary,
  type MemberOutstanding,
  type AgingBucket,
  type AuditLog,
  type PlatformDashboard,
  type PlatformSociety,
  type PlatformSocietiesResponse,
  type PlatformSocietyDetail,
  type PlatformUser,
  type PlatformUsersResponse,
  type UpdatePlatformUserInput,
  type FinancialPeriod,
  type FinancialPeriodsResponse,
  type OverrideRequestOperation,
  type CreateOverrideRequestInput,
  type OverrideRequestItem,
  type OverrideRequestsResponse,
  type ReviewOverrideInput,
  type CheckOverrideInput,
  type PlatformPayment,
  type PlatformPaymentsResponse,
  type VerifyPaymentInput,
  type PlatformReversal,
  type PlatformReversalsResponse,
  type PlatformAlert,
  type PlatformAlertsResponse,
  type PlatformAuditLog,
  type PlatformAuditResponse,
  type PlatformAnalytics,
  type PlatformWaiver,
  type PlatformWaiversResponse,
} from "@/app/lib/mobileApi";

/* ------------------------------------------------------------------ */
/* Auth                                                               */
/* ------------------------------------------------------------------ */

export function useAuth() {
  const [token, setToken] = useState<string | null>(() => getAuthToken());
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback(async (input: LoginInput) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiLogin(input);
      setUser(data.user);
      return data;
    } catch (err: any) {
      setError(err?.message ?? "Login failed.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await apiLogout();
    } catch {
      // Ignore logout errors; always clear local state.
    } finally {
      setAuthToken(null);
      setToken(null);
      setUser(null);
      setLoading(false);
    }
  }, []);

  const signUp = useCallback(async (input: SignupInput) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiSignup(input);
      return data;
    } catch (err: any) {
      setError(err?.message ?? "Signup failed.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiGetProfile();
      setUser(data.profile);
      return data.profile;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load profile.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      fetchProfile();
    }
  }, [token, fetchProfile]);

  return {
    token,
    user,
    loading,
    error,
    signIn,
    signOut,
    signUp,
    fetchProfile,
    setToken,
    setUser,
  };
}

/* ------------------------------------------------------------------ */
/* Societies                                                          */
/* ------------------------------------------------------------------ */

export function useSocieties() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetSocieties();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load societies.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const create = useCallback(async (input: { name: string; address?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCreateSociety(input);
      setData((prev: any) => (prev ? { ...prev, societies: [...prev.societies, (result as any).society] } : prev));
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to create society.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, create };
}

export function useCurrentSociety() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetCurrentSociety();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load current society.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useMembers() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetMembers();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load members.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const add = useCallback(async (input: { email: string; role?: "owner" | "admin" | "resident"; flat?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiAddMember(input);
      setData((prev: any) => (prev ? { ...prev, members: [...prev.members, (result as any).member] } : prev));
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to add member.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const update = useCallback(async (userId: string, input: { role?: "owner" | "admin" | "resident"; flat?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdateMember(userId, input);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update member.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const remove = useCallback(async (userId: string) => {
    setLoading(true);
    setError(null);
    try {
      await apiRemoveMember(userId);
    } catch (err: any) {
      setError(err?.message ?? "Failed to remove member.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, add, update, remove };
}

/* ------------------------------------------------------------------ */
/* Billing                                                            */
/* ------------------------------------------------------------------ */

export function useBills(input: { all?: boolean; page?: number; limit?: number; billingPeriod?: string; status?: string; userId?: string } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiListBills(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load bills.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.all, input.page, input.limit, input.billingPeriod, input.status, input.userId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const update = useCallback(async (billId: string, payload: { amount?: number; dueDate?: string; reason?: string; status?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdateBill(billId, payload);
      setData((prev: any) => {
        if (!prev?.bills) return prev;
        return {
          ...prev,
          bills: prev.bills.map((b: Bill) => (b._id === billId ? result.bill : b)),
        };
      });
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update bill.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const generate = useCallback(async (payload: any) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGenerateBills(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to generate bills.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, update, generate };
}

/* ------------------------------------------------------------------ */
/* Maintenance                                                        */
/* ------------------------------------------------------------------ */

export function useMaintenance(input: { all?: boolean; societyId?: string } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetMaintenance(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load maintenance.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.all, input.societyId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const create = useCallback(async (payload: any) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCreateMaintenance(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to create maintenance.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const update = useCallback(async (maintenanceId: string, payload: any) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdateMaintenance(maintenanceId, payload);
      setData((prev: any) => {
        if (!prev?.maintenance) return prev;
        return {
          ...prev,
          maintenance: prev.maintenance.map((m: MaintenanceRecord) =>
            m._id === maintenanceId ? result.maintenance : m
          ),
        };
      });
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update maintenance.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, create, update };
}

/* ------------------------------------------------------------------ */
/* Society Admin                                                      */
/* ------------------------------------------------------------------ */

export function useAdminUsers() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetAdminUsers();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load admin users.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const updateRole = useCallback(async (userId: string, role: "admin" | "resident") => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdateMemberRole(userId, { role });
      setData((prev: any) => {
        if (!prev?.members) return prev;
        return {
          ...prev,
          members: prev.members.map((m: AdminUser) =>
            m._id === userId ? { ...m, role } : m
          ),
        };
      });
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update member role.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const remove = useCallback(async (userId: string) => {
    setLoading(true);
    setError(null);
    try {
      await apiRemoveAdminUser(userId);
      setData((prev: any) => {
        if (!prev?.members) return prev;
        return {
          ...prev,
          members: prev.members.filter((m: AdminUser) => m._id !== userId),
        };
      });
    } catch (err: any) {
      setError(err?.message ?? "Failed to remove member.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, updateRole, remove };
}

export function useAdminCharts() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetAdminCharts();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load charts.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useFinancialSummary() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetFinancialSummary();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load financial summary.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useAdminSummary() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetAdminSummary();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load admin summary.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useMemberOutstanding() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetMemberOutstanding();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load member outstanding.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useCollectionReport() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetCollectionReport();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load collection report.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useAgingReport() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetAgingReport();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load aging report.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function useAuditLogs(input: { action?: string; entityType?: string; actorId?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetAuditLogs(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load audit logs.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.action, input.entityType, input.actorId, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

/* ------------------------------------------------------------------ */
/* Platform / Main Admin                                              */
/* ------------------------------------------------------------------ */

export function usePlatformDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformDashboard();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load platform dashboard.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformSocieties(input: { search?: string; status?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformSocieties(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load platform societies.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.search, input.status, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformSocietyDetail(societyId: string) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformSocietyDetail(societyId);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load society detail.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [societyId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformUsers(input: { search?: string; role?: string; platformAdmin?: boolean; fromDate?: string; toDate?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformUsers(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load platform users.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.search, input.role, input.platformAdmin, input.fromDate, input.toDate, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const setPlatformAdminStatus = useCallback(async (userId: string, platformAdmin: boolean, reason: string) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiSetPlatformAdmin(userId, { platformAdmin, reason });
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update platform admin status.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, setPlatformAdminStatus };
}

export function usePlatformUserUpdate() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback(async (userId: string, input: UpdatePlatformUserInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdatePlatformUser(userId, input);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update user.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { update, loading, error };
}

export function useFinancialPeriods(societyId: string, input: { status?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetFinancialPeriods({ societyId, ...input });
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load financial periods.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [societyId, input.status, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const lock = useCallback(async (payload: { societyId?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiLockFinancialPeriods(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to lock financial periods.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, lock };
}

export function useOverrideRequests(input: { status?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetOverrideRequests(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load override requests.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.status, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const create = useCallback(async (payload: CreateOverrideRequestInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCreateOverrideRequest(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to create override request.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const review = useCallback(async (payload: ReviewOverrideInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiReviewOverrideRequest(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to review override request.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const check = useCallback(async (payload: CheckOverrideInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCheckOverride(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to check override.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const consume = useCallback(async (payload: CheckOverrideInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiConsumeOverride(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to consume override.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, create, review, check, consume };
}

export function usePlatformPayments(input: { society?: string; user?: string; status?: string; paymentMethod?: string; reference?: string; transactionId?: string; fromDate?: string; toDate?: string; minAmount?: string; maxAmount?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformPayments(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load platform payments.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.society, input.user, input.status, input.paymentMethod, input.reference, input.transactionId, input.fromDate, input.toDate, input.minAmount, input.maxAmount, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const verify = useCallback(async (paymentId: string, input: VerifyPaymentInput) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiVerifyPayment(paymentId, input);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to verify payment.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, verify };
}

export function usePlatformReversals(input: { society?: string; payment?: string; actor?: string; fromDate?: string; toDate?: string; allocation?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformReversals(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load reversals.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.society, input.payment, input.actor, input.fromDate, input.toDate, input.allocation, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformAlerts(input: { severity?: string; category?: string; acknowledged?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformAlerts(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load alerts.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.severity, input.category, input.acknowledged, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformHealth() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformHealth();
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load health.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformAudit(input: { society?: string; action?: string; entityType?: string; actor?: string; entityId?: string; fromDate?: string; toDate?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformAudit(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load audit logs.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.society, input.action, input.entityType, input.actor, input.entityId, input.fromDate, input.toDate, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformAnalytics(input: { fromDate?: string; toDate?: string; society?: string } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformAnalytics(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load analytics.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.fromDate, input.toDate, input.society]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

export function usePlatformWaivers(input: { society?: string; status?: string; fromDate?: string; toDate?: string; actor?: string; page?: number; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPlatformWaivers(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load waivers.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.society, input.status, input.fromDate, input.toDate, input.actor, input.page, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
}

/* ------------------------------------------------------------------ */
/* Notifications                                                      */
/* ------------------------------------------------------------------ */

export function useNotifications(input: { unreadOnly?: boolean; limit?: number } = {}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetNotifications(input);
      setData(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load notifications.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, [input.unreadOnly, input.limit]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const markRead = useCallback(async (notificationId: string) => {
    setLoading(true);
    setError(null);
    try {
      await apiMarkNotificationRead(notificationId);
    } catch (err: any) {
      setError(err?.message ?? "Failed to mark notification read.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, markRead };
}

type SetDataFn<T> = Dispatch<SetStateAction<T | null>>;

/* ------------------------------------------------------------------ */
/* Profile                                                            */
/* ------------------------------------------------------------------ */

export function useProfile() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetProfile();
      setData(result.profile);
      return result.profile;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load profile.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const update = useCallback(async (input: { name?: string; phone?: string; address?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiUpdateProfile(input);
      setData((prev: any) => (prev ? { ...prev, ...(result as any).user } : (result as any).user));
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to update profile.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const resetPassword = useCallback(async (input: { currentPassword: string; newPassword: string }) => {
    setLoading(true);
    setError(null);
    try {
      await apiResetPassword(input);
    } catch (err: any) {
      setError(err?.message ?? "Failed to reset password.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { data, loading, error, refetch, update, resetPassword };
}

/* ------------------------------------------------------------------ */
/* Interest & Penalty                                                 */
/* ------------------------------------------------------------------ */

export function useInterest() {
  const [configs, setConfigs] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetInterestConfigs();
      setConfigs(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load interest configs.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const calculate = useCallback(async (payload: { billId: string; asOfDate: string; recalculate?: boolean; reason?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCalculateInterest(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to calculate interest.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const preview = useCallback(async (payload: { billId: string; asOfDate: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiPreviewInterest(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to preview interest.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createConfig = useCallback(async (payload: any) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCreateInterestConfig(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to create interest config.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const reverse = useCallback(async (payload: { allocationId: string; reason: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiReverseInterestPayment(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to reverse interest payment.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const waive = useCallback(async (payload: { billId: string; amount: number; reason: string; calculationId?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiWaiveInterest(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to waive interest.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { configs, loading, error, fetchConfigs, calculate, preview, createConfig, reverse, waive };
}

export function usePenalty() {
  const [configs, setConfigs] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchConfigs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiGetPenaltyConfigs();
      setConfigs(result);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to load penalty configs.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfigs();
  }, [fetchConfigs]);

  const apply = useCallback(async (payload: { billId: string; asOfDate: string; reason?: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiApplyPenalty(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to apply penalty.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const adjust = useCallback(async (payload: { billId: string; newAmountPaise: number; reason: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiAdjustPenalty(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to adjust penalty.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const createConfig = useCallback(async (payload: any) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiCreatePenaltyConfig(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to create penalty config.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const waive = useCallback(async (payload: { billId: string; amountPaise: number; reason: string }) => {
    setLoading(true);
    setError(null);
    try {
      const result = await apiWaivePenalty(payload);
      return result;
    } catch (err: any) {
      setError(err?.message ?? "Failed to waive penalty.");
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return { configs, loading, error, fetchConfigs, apply, adjust, createConfig, waive };
}
