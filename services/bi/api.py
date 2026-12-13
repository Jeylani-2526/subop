"""BI endpoints, base /api/bi (M9W30T4: POST /query; M9W31T4: dashboards).

Shapes, status codes and error codes follow docs/planning/bi_api_contract.md.
Export comes in Week 32.
"""

from __future__ import annotations

import json
import os
from typing import Any, Iterator, Optional, Tuple

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from services.bi.dashboard_store import DEFAULT_DASHBOARD_SCHEMA, DashboardStore
from services.bi.models import (
    DASHBOARD_INVALID,
    DASHBOARD_NOT_FOUND,
    QUERY_FAILED,
    QUERY_INVALID,
    QUERY_TIMEOUT,
    BiValidationError,
    DashboardIn,
    parse_dashboard,
    parse_query,
)
from services.bi.query import (
    DEFAULT_META_SCHEMA,
    DEFAULT_TIMEOUT_MS,
    QueryEngine,
    check_names,
)
from services.connectors.errors import ConnectorError, QueryError

router = APIRouter(prefix="/api/bi", tags=["bi"])

# Same warehouse connection as the /api/warehouse routes.
DEFAULT_WAREHOUSE_REF = "dw-main"
TIMEOUT_CODE = "POSTGRES_QUERY_TIMEOUT"


def _error(
    status: int, code: str, message: str, retryable: bool = False
) -> JSONResponse:
    # Same four-field envelope as the pipeline, CDC and warehouse routes.
    return JSONResponse(
        status_code=status,
        content={
            "error_code": code,
            "message": message,
            "connector_type": None,
            "retryable": retryable,
        },
    )


def _timeout_ms() -> int:
    try:
        value = int(os.environ.get("BI_STATEMENT_TIMEOUT_MS", DEFAULT_TIMEOUT_MS))
    except ValueError:
        return DEFAULT_TIMEOUT_MS
    return value if value > 0 else DEFAULT_TIMEOUT_MS


class BiSession:
    """Opens the warehouse connection on first use, so an unreachable
    database becomes a 503 inside the route (as WarehouseSession does)."""

    def __init__(self, connection_ref: str) -> None:
        self._ref = connection_ref
        self._layer: Optional[Any] = None

    def _warehouse(self) -> Any:
        if self._layer is None:
            from services.etl_engine.connection_resolver import resolve_connection

            self._layer, _ = resolve_connection("postgresql", self._ref)
        return self._layer

    def engine(self) -> QueryEngine:
        # BI_META_SCHEMA names the schema holding the warehouse registry.
        return QueryEngine(
            self._warehouse(),
            meta_schema=os.environ.get("BI_META_SCHEMA", DEFAULT_META_SCHEMA),
            timeout_ms=_timeout_ms(),
        )

    def store(self) -> DashboardStore:
        return DashboardStore(
            self._warehouse(),
            schema=os.environ.get("BI_DASHBOARD_SCHEMA", DEFAULT_DASHBOARD_SCHEMA),
        )

    def close(self) -> None:
        if self._layer is not None:
            from services.etl_engine.connection_resolver import release_connection

            release_connection(self._layer)
            self._layer = None


def get_session() -> Iterator[BiSession]:
    session = BiSession(os.environ.get("WAREHOUSE_REF", DEFAULT_WAREHOUSE_REF))
    try:
        yield session
    finally:
        session.close()


def _run(session: BiSession, payload: Any) -> JSONResponse:
    try:
        query = parse_query(payload)
        result = session.engine().run(query)
    except BiValidationError as exc:
        return _error(422, exc.error_code, "; ".join(exc.errors))
    except QueryError as exc:
        if exc.error_code == TIMEOUT_CODE:
            return _error(
                504,
                QUERY_TIMEOUT,
                "The query ran past the statement timeout; "
                "try a filter or fewer dimensions",
                retryable=True,
            )
        return _error(500, QUERY_FAILED, exc.message)
    except ConnectorError as exc:
        # The warehouse database is not reachable.
        return _error(503, exc.error_code, exc.message, retryable=exc.retryable)
    return JSONResponse(status_code=200, content=result.model_dump(mode="json"))


async def _read_json(request: Request, code: str) -> Tuple[Any, Optional[JSONResponse]]:
    # The body is read here, not by FastAPI, so a malformed body still gets
    # the contract's envelope and "path: reason" message.
    try:
        return json.loads(await request.body()), None
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        return None, _error(422, code, f"(root): invalid JSON: {exc}")


@router.post("/query")
async def run_query(request: Request, session: BiSession = Depends(get_session)):
    payload, failed = await _read_json(request, QUERY_INVALID)
    if failed:
        return failed
    # Database work is blocking; keep it off the event loop.
    return await run_in_threadpool(_run, session, payload)


# ---------- Dashboards (contract Section 7) ----------


def _dump(model: BaseModel, status: int = 200) -> JSONResponse:
    return JSONResponse(
        status_code=status, content=model.model_dump(mode="json", by_alias=True)
    )


def _not_found(dashboard_id: str) -> JSONResponse:
    return _error(404, DASHBOARD_NOT_FOUND, f"no dashboard with id '{dashboard_id}'")


def check_dashboard(engine: QueryEngine, dashboard: DashboardIn) -> None:
    """Every widget query is checked against the registry as POST /bi/query
    checks it, but not run. The schema must exist even with no widgets."""
    try:
        catalog = engine.catalog(dashboard.schema_name)
    except BiValidationError as exc:
        raise BiValidationError(DASHBOARD_INVALID, exc.errors) from None
    errors = []
    for i, widget in enumerate(dashboard.widgets):
        errors += [
            f"widgets[{i}].query.{e}" for e in check_names(widget.query, catalog)
        ]
    if errors:
        raise BiValidationError(DASHBOARD_INVALID, errors)


def _save(
    session: BiSession, payload: Any, dashboard_id: Optional[str] = None
) -> JSONResponse:
    try:
        dashboard = parse_dashboard(payload)
        check_dashboard(session.engine(), dashboard)
        if dashboard_id is None:
            return _dump(session.store().create(dashboard), status=201)
        saved = session.store().replace(dashboard_id, dashboard)
    except BiValidationError as exc:
        return _error(422, exc.error_code, "; ".join(exc.errors))
    except ConnectorError as exc:
        return _error(503, exc.error_code, exc.message, retryable=exc.retryable)
    return _dump(saved) if saved is not None else _not_found(dashboard_id)


@router.get("/dashboards")
def list_dashboards(session: BiSession = Depends(get_session)):
    try:
        summaries = session.store().list_dashboards()
    except ConnectorError as exc:
        return _error(503, exc.error_code, exc.message, retryable=exc.retryable)
    return JSONResponse(
        status_code=200,
        content=[s.model_dump(mode="json", by_alias=True) for s in summaries],
    )


@router.post("/dashboards")
async def create_dashboard(request: Request, session: BiSession = Depends(get_session)):
    payload, failed = await _read_json(request, DASHBOARD_INVALID)
    if failed:
        return failed
    return await run_in_threadpool(_save, session, payload)


@router.get("/dashboards/{dashboard_id}")
def get_dashboard(dashboard_id: str, session: BiSession = Depends(get_session)):
    try:
        dashboard = session.store().get(dashboard_id)
    except ConnectorError as exc:
        return _error(503, exc.error_code, exc.message, retryable=exc.retryable)
    return _dump(dashboard) if dashboard is not None else _not_found(dashboard_id)


@router.put("/dashboards/{dashboard_id}")
async def replace_dashboard(
    dashboard_id: str, request: Request, session: BiSession = Depends(get_session)
):
    payload, failed = await _read_json(request, DASHBOARD_INVALID)
    if failed:
        return failed
    return await run_in_threadpool(_save, session, payload, dashboard_id)
