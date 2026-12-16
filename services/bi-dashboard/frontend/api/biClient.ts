// services/bi-dashboard/frontend/api/biClient.ts
// M9W30T8 — POST /bi/query; M9W31T12 — dashboard endpoints

import type {
  BiQuery,
  QueryResult,
  Dashboard,
  DashboardInput,
  DashboardSummary,
} from "./biTypes";

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8000/api";

// ─── Hata sınıfı ─────────────────────────────────────

export class BiApiError extends Error {
  status: number;
  error_code: string;
  retryable: boolean;

  constructor(
    status: number,
    error_code: string,
    message: string,
    retryable: boolean,
  ) {
    super(message);
    this.name = "BiApiError";
    this.status = status;
    this.error_code = error_code;
    this.retryable = retryable;
  }
}

async function throwBiError(res: Response): Promise<never> {
  let error_code = "BI_UNKNOWN_ERROR";
  let message = `HTTP ${res.status}`;
  let retryable = false;
  try {
    const body = (await res.json()) as {
      error_code?: string;
      message?: string;
      retryable?: boolean;
    };
    if (body.error_code) error_code = body.error_code;
    if (body.message) message = body.message;
    if (body.retryable != null) retryable = body.retryable;
  } catch {
    // JSON parse başarısız (proxy 502 vb.) — varsayılanları kullan
  }
  throw new BiApiError(res.status, error_code, message, retryable);
}

// ─── API Fonksiyonları ────────────────────────────────

export async function runQuery(query: BiQuery): Promise<QueryResult> {
  const res = await fetch(`${BASE_URL}/bi/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
  });
  if (!res.ok) await throwBiError(res);
  return res.json();
}

// GET /bi/dashboards
export async function listDashboards(): Promise<DashboardSummary[]> {
  const res = await fetch(`${BASE_URL}/bi/dashboards`);
  if (!res.ok) await throwBiError(res);
  return res.json();
}

// POST /bi/dashboards
export async function createDashboard(
  dashboard: DashboardInput,
): Promise<Dashboard> {
  const res = await fetch(`${BASE_URL}/bi/dashboards`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dashboard),
  });
  if (!res.ok) await throwBiError(res);
  return res.json();
}

// GET /bi/dashboards/{id}
export async function getDashboard(id: string): Promise<Dashboard> {
  const res = await fetch(
    `${BASE_URL}/bi/dashboards/${encodeURIComponent(id)}`,
  );
  if (!res.ok) await throwBiError(res);
  return res.json();
}

// PUT /bi/dashboards/{id}
export async function updateDashboard(
  id: string,
  dashboard: DashboardInput,
): Promise<Dashboard> {
  const res = await fetch(
    `${BASE_URL}/bi/dashboards/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(dashboard),
    },
  );
  if (!res.ok) await throwBiError(res);
  return res.json();
}
