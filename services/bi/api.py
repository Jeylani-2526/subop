"""BI endpoints, base /api/bi (M9W30T4: POST /query).

Shapes, status codes and error codes follow docs/planning/bi_api_contract.md.
The dashboards endpoints come in Week 31 and export in Week 32.
"""

from __future__ import annotations

import json
import os
from typing import Any, Iterator, Optional

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from services.bi.models import (
    QUERY_FAILED,
    QUERY_INVALID,
    QUERY_TIMEOUT,
    BiValidationError,
    parse_query,
)
from services.bi.query import DEFAULT_META_SCHEMA, DEFAULT_TIMEOUT_MS, QueryEngine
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

    def engine(self) -> QueryEngine:
        if self._layer is None:
            from services.etl_engine.connection_resolver import resolve_connection

            self._layer, _ = resolve_connection("postgresql", self._ref)
        return QueryEngine(
            self._layer,
            meta_schema=os.environ.get("BI_META_SCHEMA", DEFAULT_META_SCHEMA),
            timeout_ms=_timeout_ms(),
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


@router.post("/query")
async def run_query(request: Request, session: BiSession = Depends(get_session)):
    # The body is read here, not by FastAPI, so a malformed body still gets
    # the contract's envelope and "path: reason" message.
    try:
        payload = json.loads(await request.body())
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        return _error(422, QUERY_INVALID, f"(root): invalid JSON: {exc}")
    # Database work is blocking; keep it off the event loop.
    return await run_in_threadpool(_run, session, payload)
