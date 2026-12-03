// services/bi-dashboard/frontend/api/biClient.ts
// M9W30T8 — POST /bi/query şimdi; dashboard endpoint'leri W31'de doldurulacak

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
