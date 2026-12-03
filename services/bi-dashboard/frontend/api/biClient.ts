// services/bi-dashboard/frontend/api/biClient.ts

import type {
  BiQuery,
  QueryResult,
  Dashboard,
  DashboardInput,
  DashboardSummary,
} from "./biTypes";

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

export async function runQuery(query: BiQuery): Promise<QueryResult> {
  const res = await fetch(`${BASE_URL}/bi/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
  });
  if (!res.ok) throw await res.json();
  return res.json();
}

// W31 — GET /bi/dashboards
export async function listDashboards(): Promise<DashboardSummary[]> {
  throw new Error("listDashboards: W31'de implement edilecek");
}

// W31 — POST /bi/dashboards
export async function createDashboard(
  _dashboard: DashboardInput,
): Promise<Dashboard> {
  throw new Error("createDashboard: W31'de implement edilecek");
}

// W31 — GET /bi/dashboards/{id}
export async function getDashboard(_id: string): Promise<Dashboard> {
  throw new Error("getDashboard: W31'de implement edilecek");
}

// W31 — PUT /bi/dashboards/{id}
export async function updateDashboard(
  _id: string,
  _dashboard: DashboardInput,
): Promise<Dashboard> {
  throw new Error("updateDashboard: W31'de implement edilecek");
}