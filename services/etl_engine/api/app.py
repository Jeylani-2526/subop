"""
ETL Engine API routes (M5W15T4).

Week 16 (M5W16T4) adds pagination to GET /api/pipelines/ and a new
GET /api/kpis route aggregating real figures from pipeline_store and
run_store. average_quality_score is null whenever no run has a real
quality_score yet (T2's Data Quality hook is still a stub) — an
honest null rather than a fabricated number.
"""

from __future__ import annotations

import os
import sys
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Body, FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

_THIS_DIR = os.path.dirname(os.path.abspath(__file__))
_ETL_ENGINE_DIR = os.path.dirname(_THIS_DIR)
if _ETL_ENGINE_DIR not in sys.path:
    sys.path.insert(0, _ETL_ENGINE_DIR)

import connection_resolver  # noqa: E402
import executor  # noqa: E402
import pipeline_store  # noqa: E402
import run_store  # noqa: E402
from compliance_check import (  # noqa: E402
    ComplianceCheckFailed,
    check_verbis_registration,
)
from pipeline import PipelineValidationError, parse_pipeline  # noqa: E402

app = FastAPI(title="SUBOP ETL Engine API")

_raw_origins = os.getenv(
    "SUBOP_CORS_ORIGINS",
    "http://localhost:5173,http://localhost:5174",
)
_allow_origins = [o.strip() for o in _raw_origins.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# M7W26T6 — CDC status routes, base /api/cdc. Mounted here rather than in a
# second app, so the dashboard reaches them on the same base URL.
from services.cdc.api import router as cdc_router  # noqa: E402

app.include_router(cdc_router)

# M8W29T1 — warehouse schema routes, base /api/warehouse, same base URL.
from services.warehouse.api import router as warehouse_router  # noqa: E402

app.include_router(warehouse_router)


from services.bi.api import router as bi_router  # noqa: E402

app.include_router(bi_router)


def _error_envelope(
    error_code: str,
    message: str,
    *,
    connector_type: Any = None,
    retryable: bool = False,
) -> Dict[str, Any]:
    return {
        "error_code": error_code,
        "message": message,
        "connector_type": connector_type,
        "retryable": retryable,
    }


@app.get("/api/pipelines/")
def list_pipelines_route(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
):
    """
    GET /api/pipelines/ - paginated pipeline list (M5W16T4).

    Returns {items, total, page, page_size} — DataTable.tsx's
    pagination props already expect this shape. `total` is the full
    unpaginated count so the client can compute page count and the
    "Showing X-Y of Z" label without a separate request.
    """
    all_pipelines = pipeline_store.list_pipelines()
    total = len(all_pipelines)
    start = (page - 1) * page_size
    end = start + page_size
    items = all_pipelines[start:end]

    return JSONResponse(
        status_code=200,
        content={
            "items": items,
            "total": total,
            "page": page,
            "page_size": page_size,
        },
    )


@app.post("/api/pipelines/", status_code=201)
def create_pipeline_route(payload: Dict[str, Any] = Body(...)):
    """POST /api/pipelines/ - API spec Section 3."""
    try:
        parsed = parse_pipeline(payload)
    except PipelineValidationError as exc:
        return JSONResponse(
            status_code=400,
            content=_error_envelope(
                "DSL_VALIDATION_FAILED",
                "; ".join(exc.errors),
            ),
        )

    try:
        check_verbis_registration(
            parsed.processing_purpose,
            parsed.data_subject_categories,
            parsed.transfer_recipients,
        )
    except ComplianceCheckFailed as exc:
        return JSONResponse(
            status_code=422,
            content=_error_envelope(
                "VERBIS_REGISTRATION_INCOMPLETE",
                exc.message,
            ),
        )

    record = pipeline_store.create_pipeline(
        name=parsed.name,
        source=payload["source"],
        transformations=payload.get("transformations") or [],
        target=payload["target"],
    )

    executor.execute_pipeline(parsed, pipeline_id=record["id"])

    # Attach the latest run's id to the response, through each
    # store's own functions — never touching _runs or _pipelines
    # directly.
    runs = run_store.get_runs_for_pipeline(record["id"])
    if runs:
        record = pipeline_store.set_latest_run_id(record["id"], runs[-1]["run_id"])

    return JSONResponse(status_code=201, content=record)


@app.get("/api/pipelines/{pipeline_id}/runs/{run_id}")
def get_run_status_route(pipeline_id: str, run_id: str):
    """GET /api/pipelines/{id}/runs/{run_id} - API spec Section 4."""
    if not pipeline_store.pipeline_exists(pipeline_id):
        return JSONResponse(
            status_code=404,
            content=_error_envelope(
                "PIPELINE_NOT_FOUND",
                f"Pipeline '{pipeline_id}' not found.",
            ),
        )

    try:
        run = run_store.get_run(run_id)
    except KeyError:
        return JSONResponse(
            status_code=404,
            content=_error_envelope(
                "RUN_NOT_FOUND",
                f"Run '{run_id}' not found.",
            ),
        )

    if run["pipeline_id"] != pipeline_id:
        return JSONResponse(
            status_code=404,
            content=_error_envelope(
                "RUN_NOT_FOUND",
                f"Run '{run_id}' not found for pipeline '{pipeline_id}'.",
            ),
        )

    return JSONResponse(status_code=200, content=run)


def _cdc_latency_ms() -> Optional[float]:
    """M8W28T4: e2e p95 over the newest 100 CDC events, every table
    (cdc_api_contract.md Section 9). null when nothing is measured yet or the
    warehouse database is not reachable, so the other KPIs still answer."""
    from services.cdc.latency_store import LatencyStore
    from services.connectors.errors import ConnectorError

    try:
        layer, _ = connection_resolver.resolve_connection(
            "postgresql", os.environ.get("CDC_STATE_REF", "dw-main")
        )
    except (ConnectorError, ImportError):
        return None
    try:
        store = LatencyStore(layer)
        store.ensure_schema()
        summary = store.summary()
    except ConnectorError:
        return None
    finally:
        connection_resolver.release_connection(layer)
    return summary["e2e"]["p95_ms"] if summary is not None else None


def _parse_timestamp(value: Optional[str]) -> Optional[datetime]:
    # The stores write UTC ISO 8601; a timestamp without a zone is taken as UTC.
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _kpi_aggregates() -> Dict[str, Any]:
    """
    Aggregate live KPI figures from pipeline_store and run_store —
    no separate KPI store; computed fresh on each request (M5W16T4).

    - pipeline_count: total pipelines, live count.
    - rows_processed_today: sum of rows_written across every run whose
      finished_at falls on today's UTC calendar date, regardless of
      status (a failed run's rows_written is 0 by construction, so
      including it changes nothing).
    - average_quality_score: mean of quality_score across only the
      runs that actually have one. None (not 0, not a guess) when no
      run has one yet — honest status while T2's Data Quality hook is
      still a stub returning quality_score=None for every run.
    - connector_count / connector_types: read from connection_resolver's
      registry, the same source that decides which connector_types a
      pipeline can use, so the number is never hardcoded (M6W21T2).
    - pipelines_created_today / last_run_finished_at (M9W31T4): what the
      Overview trend lines compare against. last_run_finished_at counts
      every finished run, failed ones too, like rows_processed_today;
      None when no run has finished.
    """
    pipelines = pipeline_store.list_pipelines()
    pipeline_count = len(pipelines)

    today = datetime.now(timezone.utc).date()
    rows_processed_today = 0
    pipelines_created_today = 0
    last_finished: Optional[datetime] = None
    last_run_finished_at: Optional[str] = None
    quality_scores: List[float] = []

    for p in pipelines:
        created = _parse_timestamp(p.get("created_at"))
        if created is not None and created.date() == today:
            pipelines_created_today += 1

        for run in run_store.get_runs_for_pipeline(p["id"]):
            finished = _parse_timestamp(run.get("finished_at"))
            if finished is not None:
                if finished.date() == today:
                    rows_processed_today += run.get("rows_written") or 0
                if last_finished is None or finished > last_finished:
                    last_finished = finished
                    last_run_finished_at = run["finished_at"]

            quality_score = run.get("quality_score")
            if quality_score is not None:
                quality_scores.append(quality_score)

    average_quality_score: Optional[float] = (
        sum(quality_scores) / len(quality_scores) if quality_scores else None
    )

    # A missing driver must not take down every KPI card; null lets the
    # frontend show its "—" fallback instead.
    try:
        connector_types: Optional[List[str]] = sorted(
            connection_resolver._connector_classes()
        )
    except ImportError:
        connector_types = None

    return {
        "pipeline_count": pipeline_count,
        "pipelines_created_today": pipelines_created_today,
        "rows_processed_today": rows_processed_today,
        "last_run_finished_at": last_run_finished_at,
        "average_quality_score": average_quality_score,
        "connector_count": (
            len(connector_types) if connector_types is not None else None
        ),
        "connector_types": connector_types,
        "cdc_latency_ms": _cdc_latency_ms(),
    }


@app.get("/api/kpis")
def get_kpis_route():
    """
    GET /api/kpis - live KPI aggregation (M5W16T4).

    Unblocks Beyza's T8 (HomePage KPISummaryCard live wiring),
    replacing the frontend's MOCK_KPI.
    """
    return JSONResponse(status_code=200, content=_kpi_aggregates())
