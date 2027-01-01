/**
 * Browser-side client for the staff API (`/api/admin/*`).
 */
import { ApiError } from "./content";
import type { InkTierId, BillingPeriod } from "./ink";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      (data as { error?: string } | null)?.error ?? "Request failed.",
      response.status,
    );
  }
  return data as T;
}

export interface AdminUserRef {
  id: string;
  name: string;
  username: string | null;
  email: string;
}

export interface AdminReport {
  id: string;
  reporterId: string;
  targetUserId: string;
  targetType: string;
  targetId: string | null;
  reason: string;
  details: string;
  images?: { url: string; key: string }[];
  status: string;
  createdAt: number;
  reporter: AdminUserRef | null;
  targetUser: AdminUserRef | null;
  targetName: string | null;
}

export type AdminReportStatus = "open" | "resolved" | "dismissed";

export async function fetchAdminReports(): Promise<AdminReport[]> {
  const data = await request<{ reports: AdminReport[] }>("/api/admin/reports");
  return data.reports;
}

export async function updateAdminReport(
  id: string,
  status: AdminReportStatus,
): Promise<AdminReport> {
  const data = await request<{ report: AdminReport }>(
    `/api/admin/reports/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify({ status }) },
  );
  return data.report;
}

export async function deleteAdminReport(id: string): Promise<void> {
  await request(`/api/admin/reports/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}


export interface AdminUserDetail {
  id: string;
  name: string;
  email: string;
  username: string | null;
  image: string | null;
  plan: InkTierId;
  billingPeriod: BillingPeriod;
  inkBalance: number;
  inkMaxCapacity: number;
  inkRegenPerMin: number;
  inkLastUpdatedAt: number | null;
  createdAt: number;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripeCancelAtPeriodEnd: boolean;
  stripeCurrentPeriodEnd: number | null;
  pendingPlan: string | null;
  pendingBillingPeriod: string | null;
  pendingPlanEffectiveAt: number | null;
  planOverride: boolean;
  emailVerified: boolean;
  banned: boolean;
}

export interface AdminUserUpdate {
  name?: string;
  username?: string | null;
  email?: string;
  plan?: InkTierId;
  billingPeriod?: BillingPeriod;
  planOverride?: boolean;
  inkBalance?: number;
  inkMaxCapacity?: number;
  inkRegenPerMin?: number;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  stripeCancelAtPeriodEnd?: boolean;
  banned?: boolean;
}

export async function fetchAdminUser(
  idOrUsername: string,
): Promise<AdminUserDetail> {
  const data = await request<{ user: AdminUserDetail }>(
    `/api/admin/users/${encodeURIComponent(idOrUsername)}`,
  );
  return data.user;
}

export async function updateAdminUser(
  id: string,
  patch: AdminUserUpdate,
): Promise<AdminUserDetail> {
  const data = await request<{ user: AdminUserDetail }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
  );
  return data.user;
}

export async function deleteAdminUser(idOrUsername: string): Promise<void> {
  await request(`/api/admin/users/${encodeURIComponent(idOrUsername)}`, {
    method: "DELETE",
  });
}

export async function deleteAdminBot(slug: string): Promise<void> {
  await request(`/api/admin/bots/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}

export async function deleteAdminLorebook(slug: string): Promise<void> {
  await request(`/api/admin/lorebooks/${encodeURIComponent(slug)}`, {
    method: "DELETE",
  });
}
