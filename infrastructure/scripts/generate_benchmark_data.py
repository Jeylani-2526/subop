#!/usr/bin/env python3
"""Generate the KPI benchmark data in its own schema, bench (M9W32T2).

    python infrastructure/scripts/generate_benchmark_data.py --rows 1000000 --tables etl
    python infrastructure/scripts/generate_benchmark_data.py --rows 5000 --tables star
    python infrastructure/scripts/generate_benchmark_data.py --check
    python infrastructure/scripts/generate_benchmark_data.py --reset-target

The same --rows and --seed always give the same rows; --check prints each
table's row count and checksum, so two runs can be shown to use the same data.
Only the bench tables listed below are dropped or emptied. The CDC publication
names its tables one by one, so bench is never captured.
"""

from __future__ import annotations

import argparse
import random
import sys
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from itertools import islice
from pathlib import Path
from typing import Any, Iterator, List, Optional, Sequence, Tuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

SCHEMA = "bench"
DEFAULT_SEED = 20261228
CONNECTION_REF = "pg-main"
BATCH_ROWS = 1000

# One extra row with no amount for every NULL_EVERY - 1 complete rows, so the
# pipeline's drop_null_rows step has work and still writes exactly --rows rows.
NULL_EVERY = 101

# 24 whole months, fixed so that the data never depends on today's date.
FIRST_DAY = datetime(2024, 12, 1, tzinfo=timezone.utc)
LAST_DAY = datetime(2026, 12, 1, tzinfo=timezone.utc)  # exclusive

CITIES = (
    ("İstanbul", 30),
    ("Ankara", 18),
    ("İzmir", 14),
    ("Bursa", 10),
    ("Antalya", 9),
    ("Eskişehir", 7),
    ("Şanlıurfa", 6),
    ("Muğla", 6),
)
STATUSES = (("paid", 60), ("shipped", 25), ("pending", 10), ("cancelled", 5))

# table -> (column, type) pairs, in insert order
TABLES = {
    "orders_raw": (
        ("id", "BIGINT PRIMARY KEY"),
        ("qty_text", "VARCHAR(8) NOT NULL"),
        ("amount", "NUMERIC(12,2)"),
        ("note", "VARCHAR(16) NOT NULL"),
    ),
    "orders_loaded": (
        ("id", "BIGINT PRIMARY KEY"),
        ("quantity", "INTEGER NOT NULL"),
        ("amount", "NUMERIC(12,2) NOT NULL"),
    ),
    "customers": (
        ("id", "BIGINT PRIMARY KEY"),
        ("city", "VARCHAR(64) NOT NULL"),
    ),
    "orders": (
        ("id", "BIGINT PRIMARY KEY"),
        ("customer_id", "BIGINT NOT NULL"),
        ("status", "VARCHAR(32) NOT NULL"),
        ("quantity", "INTEGER NOT NULL"),
        ("amount", "NUMERIC(12,2) NOT NULL"),
        ("created_at", "TIMESTAMPTZ NOT NULL"),
    ),
}
GROUPS = {"etl": ("orders_raw", "orders_loaded"), "star": ("customers", "orders")}
GROUPS["all"] = GROUPS["etl"] + GROUPS["star"]

Row = Tuple[Any, ...]


def _amount(rng: random.Random, quantity: int) -> Decimal:
    return Decimal(quantity * rng.randint(500, 50_000)).scaleb(-2)


def _pick(rng: random.Random, weighted: Sequence[Tuple[str, int]]) -> str:
    values, weights = zip(*weighted)
    return rng.choices(values, weights)[0]


def raw_rows(rows: int, seed: int) -> Iterator[Row]:
    """`rows` complete orders, plus rows // 100 without an amount."""
    rng = random.Random(f"{seed}-raw")
    for i in range(1, rows + rows // (NULL_EVERY - 1) + 1):
        quantity = rng.randint(1, 9)
        amount = _amount(rng, quantity)
        yield (
            i,
            str(quantity),
            None if i % NULL_EVERY == 0 else amount,
            f"note-{rng.randint(1, 999)}",
        )


def customer_count(rows: int) -> int:
    return max(len(CITIES), rows // 10)


def customer_rows(rows: int, seed: int) -> Iterator[Row]:
    """One customer per ten orders. No names: only an id and a city."""
    rng = random.Random(f"{seed}-customers")
    for i in range(1, customer_count(rows) + 1):
        # The first customers cover every city, whatever --rows is.
        city = CITIES[i - 1][0] if i <= len(CITIES) else _pick(rng, CITIES)
        yield (i, city)


def order_rows(rows: int, seed: int) -> Iterator[Row]:
    rng = random.Random(f"{seed}-orders")
    customers = customer_count(rows)
    seconds = int((LAST_DAY - FIRST_DAY).total_seconds())
    for i in range(1, rows + 1):
        quantity = rng.randint(1, 9)
        yield (
            i,
            rng.randint(1, customers),
            _pick(rng, STATUSES),
            quantity,
            _amount(rng, quantity),
            FIRST_DAY + timedelta(seconds=rng.randrange(seconds)),
        )


ROW_SOURCES = {
    "orders_raw": raw_rows,
    "customers": customer_rows,
    "orders": order_rows,
}


def _insert(layer: Any, table: str, names: List[str], source: Iterator[Row]) -> int:
    placeholder = "(" + ", ".join(["%s"] * len(names)) + ")"
    head = f"INSERT INTO {table} ({', '.join(names)}) VALUES "
    written = 0
    while batch := list(islice(source, BATCH_ROWS)):
        layer.execute_write(
            head + ", ".join([placeholder] * len(batch)),
            [value for row in batch for value in row],
        )
        written += len(batch)
    return written


def generate(
    layer: Any, rows: int, seed: int, group: str = "all", schema: str = SCHEMA
) -> None:
    """Recreate the group's tables and fill them; orders_loaded stays empty."""
    layer.execute_write(f"CREATE SCHEMA IF NOT EXISTS {schema}")
    for table in GROUPS[group]:
        name, columns = f"{schema}.{table}", TABLES[table]
        layer.execute_write(f"DROP TABLE IF EXISTS {name}")
        body = ", ".join(f"{column} {kind}" for column, kind in columns)
        layer.execute_write(f"CREATE TABLE {name} ({body})")
        if table in ROW_SOURCES:
            _insert(
                layer, name, [c for c, _ in columns], ROW_SOURCES[table](rows, seed)
            )
        layer.execute_write(f"ANALYZE {name}")


def reset_target(layer: Any, schema: str = SCHEMA) -> None:
    layer.execute_write(f"TRUNCATE {schema}.orders_loaded")


def check(layer: Any, schema: str = SCHEMA) -> List[Tuple[str, int, str]]:
    """(table, rows, checksum) for each bench table that exists.

    The checksum adds up one hash per row, so row order does not matter.
    """
    report = []
    for table, columns in TABLES.items():
        name = f"{schema}.{table}"
        found = layer.execute_query("SELECT to_regclass(%s) AS t", (name,))
        if not found[0]["t"]:
            continue
        # A timestamp's text depends on the session time zone; its epoch does not.
        values = ", ".join(
            f"extract(epoch FROM {c})" if kind.startswith("TIMESTAMPTZ") else c
            for c, kind in columns
        )
        row = layer.execute_query(
            f"SELECT count(*) AS n, coalesce(sum(hashtextextended("
            f"ROW({values})::text, 0)::numeric), 0)::text AS checksum FROM {name}"
        )[0]
        report.append((name, row["n"], row["checksum"]))
    return report


def _positive(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return number


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generate, check or reset the KPI benchmark data (schema bench)."
    )
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--rows", type=_positive, help="orders to generate")
    action.add_argument(
        "--check", action="store_true", help="print row counts and checksums only"
    )
    action.add_argument(
        "--reset-target", action="store_true", help="empty bench.orders_loaded"
    )
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument(
        "--tables",
        choices=sorted(GROUPS),
        default="all",
        help="etl: the pipeline's source and target; star: orders and customers",
    )
    args = parser.parse_args(argv)

    from services.connectors.errors import ConnectorError
    from services.etl_engine.connection_resolver import (
        release_connection,
        resolve_connection,
    )
    from services.warehouse.schema_generator import _load_dotenv

    _load_dotenv()
    layer = None
    try:
        layer, _ = resolve_connection("postgresql", CONNECTION_REF)
        if args.rows:
            generate(layer, args.rows, args.seed, args.tables)
            print(f"rows={args.rows} seed={args.seed} tables={args.tables}")
        elif args.reset_target:
            reset_target(layer)
        for name, count, checksum in check(layer):
            print(f"  {name}: {count} rows, checksum {checksum}")
    except ConnectorError as exc:
        print(f"Failed: {exc.error_code}: {exc.message}", file=sys.stderr)
        return 4
    finally:
        if layer is not None:
            release_connection(layer)
    return 0


if __name__ == "__main__":
    sys.exit(main())
