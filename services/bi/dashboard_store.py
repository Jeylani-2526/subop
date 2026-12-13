"""Saved dashboards in bi_meta.dashboards (M9W31T4, bi_api_contract.md Section 7)."""

from __future__ import annotations

import json
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from services.bi.models import Dashboard, DashboardIn, DashboardSummary

DEFAULT_DASHBOARD_SCHEMA = "bi_meta"

_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def _utc(value: datetime) -> datetime:
    return value.astimezone(timezone.utc)


def normalise_id(value: str) -> Optional[str]:
    """The id is a UUID string; anything else can't name a saved dashboard."""
    try:
        return str(uuid.UUID(value))
    except (ValueError, AttributeError, TypeError):
        return None


class DashboardStore:
    """One dashboard per row. The validated DashboardIn is kept whole in
    config; name and schema_id are copied out for the list. Every write is
    one execute_write, which the Postgres connector commits on its own."""

    def __init__(self, layer: Any, schema: str = DEFAULT_DASHBOARD_SCHEMA) -> None:
        if not _IDENTIFIER.match(schema):
            raise ValueError(f"not a valid schema name: '{schema}'")
        self._layer = layer
        self._schema = schema
        self.table = f"{schema}.dashboards"

    def ensure_table(self) -> None:
        self._layer.execute_write(f"CREATE SCHEMA IF NOT EXISTS {self._schema}")
        self._layer.execute_write(f"""
            CREATE TABLE IF NOT EXISTS {self.table} (
                id          UUID        PRIMARY KEY,
                name        TEXT        NOT NULL,
                schema_id   TEXT        NOT NULL,
                config      JSONB       NOT NULL,
                created_at  TIMESTAMPTZ NOT NULL,
                updated_at  TIMESTAMPTZ NOT NULL
            )
            """)

    def list_dashboards(self) -> List[DashboardSummary]:
        self.ensure_table()
        rows = self._layer.execute_query(
            f"SELECT id, name, schema_id, "
            f"jsonb_array_length(config->'widgets') AS widget_count, updated_at "
            f"FROM {self.table} ORDER BY updated_at DESC, id"
        )
        return [
            DashboardSummary.model_validate(
                {
                    "id": str(r["id"]),
                    "name": r["name"],
                    "schema": r["schema_id"],
                    "widget_count": r["widget_count"],
                    "updated_at": _utc(r["updated_at"]),
                }
            )
            for r in rows
        ]

    def get(self, dashboard_id: str) -> Optional[Dashboard]:
        key = normalise_id(dashboard_id)
        if key is None:
            return None
        self.ensure_table()
        rows = self._layer.execute_query(
            f"SELECT id, config, created_at, updated_at FROM {self.table} WHERE id = %s",
            (key,),
        )
        if not rows:
            return None
        row = rows[0]
        config = row["config"]
        if isinstance(config, str):
            config = json.loads(config)
        return self._dashboard(
            str(row["id"]), config, row["created_at"], row["updated_at"]
        )

    def create(self, dashboard: DashboardIn) -> Dashboard:
        self.ensure_table()
        key = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        config = dashboard.model_dump(mode="json", by_alias=True)
        self._layer.execute_write(
            f"INSERT INTO {self.table} "
            f"(id, name, schema_id, config, created_at, updated_at) "
            f"VALUES (%s, %s, %s, %s::jsonb, %s, %s)",
            (
                key,
                dashboard.name,
                dashboard.schema_name,
                json.dumps(config),
                now,
                now,
            ),
        )
        return self._dashboard(key, config, now, now)

    def replace(self, dashboard_id: str, dashboard: DashboardIn) -> Optional[Dashboard]:
        """The whole dashboard is replaced; created_at is kept. None when
        no dashboard has this id."""
        key = normalise_id(dashboard_id)
        if key is None:
            return None
        self.ensure_table()
        config = dashboard.model_dump(mode="json", by_alias=True)
        changed = self._layer.execute_write(
            f"UPDATE {self.table} SET name = %s, schema_id = %s, "
            f"config = %s::jsonb, updated_at = %s WHERE id = %s",
            (
                dashboard.name,
                dashboard.schema_name,
                json.dumps(config),
                datetime.now(timezone.utc),
                key,
            ),
        )
        return self.get(key) if changed else None

    @staticmethod
    def _dashboard(
        key: str, config: Dict[str, Any], created_at: datetime, updated_at: datetime
    ) -> Dashboard:
        return Dashboard.model_validate(
            {
                **config,
                "id": key,
                "created_at": _utc(created_at),
                "updated_at": _utc(updated_at),
            }
        )
