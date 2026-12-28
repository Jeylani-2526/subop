"""tests/test_benchmark_data.py — M9W32T2.

The row generators need no database. The rest runs against a real PostgreSQL in
throwaway schemas, never in bench itself.
"""

from __future__ import annotations

import copy
import importlib.util
import json
import uuid
from pathlib import Path

import pytest

from services.abstraction.abstraction_layer import AbstractionLayer
from services.warehouse.metadata import load_definition, validate_definition
from services.warehouse.scd_loader import WarehouseLoader
from services.warehouse.schema_generator import SchemaGenerator

REPO = Path(__file__).resolve().parents[1]
DEFINITIONS = REPO / "services" / "warehouse" / "definitions"
STAR = DEFINITIONS / "bench_orders_star.json"

_spec = importlib.util.spec_from_file_location(
    "generate_benchmark_data",
    REPO / "infrastructure" / "scripts" / "generate_benchmark_data.py",
)
bench = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bench)

SEED = bench.DEFAULT_SEED
PINNED_RAW = [("1", "7", "1397.48", "note-662"), ("2", "6", "890.16", "note-568")]


@pytest.fixture
def layer(test_db_connection):
    return AbstractionLayer(connector=test_db_connection, database="postgresql")


@pytest.fixture
def names(layer):
    suffix = uuid.uuid4().hex[:8]
    out = {k: f"test_{k}_{suffix}" for k in ("bench", "dw", "meta")}
    yield out
    for name in out.values():
        layer.execute_write(f"DROP SCHEMA IF EXISTS {name} CASCADE")


@pytest.mark.parametrize("table", sorted(bench.ROW_SOURCES))
def test_same_seed_gives_same_rows(table):
    source = bench.ROW_SOURCES[table]
    assert list(source(500, SEED)) == list(source(500, SEED))
    assert list(source(500, SEED)) != list(source(500, SEED + 1))


def test_first_rows_are_fixed():
    # Pinned: a change here means older KPI runs used different data.
    assert [tuple(map(str, r)) for r in bench.raw_rows(2, SEED)] == PINNED_RAW


@pytest.mark.parametrize("rows", [1, 99, 100, 101, 199, 5000])
def test_raw_rows_hold_exactly_the_requested_complete_rows(rows):
    amounts = [row[2] for row in bench.raw_rows(rows, SEED)]
    assert sum(a is not None for a in amounts) == rows
    assert sum(a is None for a in amounts) == rows // 100


def test_small_set_covers_every_city_and_24_months():
    city_of = dict(bench.customer_rows(5000, SEED))
    orders = list(bench.order_rows(5000, SEED))
    assert {city_of[o[1]] for o in orders} == {c for c, _ in bench.CITIES}
    assert len({(o[5].year, o[5].month) for o in orders}) == 24


def test_star_definition_is_valid_and_has_its_own_names():
    def table_names(defn):
        return {defn.fact.name} | {d.name for d in defn.dimensions}

    star = load_definition(STAR)
    for path in DEFINITIONS.glob("*.json"):
        if path != STAR:
            other = load_definition(path)
            assert other.name != star.name
            assert not table_names(other) & table_names(star)


def test_generate_check_and_reset(layer, names):
    schema = names["bench"]
    bench.generate(layer, 1500, SEED, schema=schema)
    first = bench.check(layer, schema)
    assert {name.split(".")[1]: n for name, n, _ in first} == {
        "orders_raw": 1515,
        "orders_loaded": 0,
        "customers": 150,
        "orders": 1500,
    }

    bench.generate(layer, 1500, SEED, schema=schema)
    assert bench.check(layer, schema) == first
    layer.execute_write("SET TIME ZONE 'Asia/Tokyo'")
    assert bench.check(layer, schema) == first

    layer.execute_write(f"UPDATE {schema}.orders_raw SET note = 'x' WHERE id = 7")
    assert bench.check(layer, schema) != first

    layer.execute_write(f"INSERT INTO {schema}.orders_loaded VALUES (1, 1, 1)")
    bench.reset_target(layer, schema)
    counts = {name: n for name, n, _ in bench.check(layer, schema)}
    assert counts[f"{schema}.orders_loaded"] == 0


def test_etl_group_leaves_the_star_tables_alone(layer, names):
    schema = names["bench"]
    bench.generate(layer, 100, SEED, "star", schema)
    before = bench.check(layer, schema)
    bench.generate(layer, 200, SEED, "etl", schema)
    after = {name: rest for name, *rest in bench.check(layer, schema)}
    for name, *rest in before:
        assert after[name] == rest


def test_star_loads_with_no_unmatched_rows(layer, names):
    bench.generate(layer, 1000, SEED, "star", names["bench"])
    data = copy.deepcopy(json.loads(STAR.read_text(encoding="utf-8")))
    data["fact"]["source_table"] = f"{names['bench']}.orders"
    data["dimensions"][0]["source_table"] = f"{names['bench']}.customers"
    defn = validate_definition(data)

    SchemaGenerator(layer, names["dw"], names["meta"]).generate(defn)
    reports = WarehouseLoader(defn, layer, layer, names["dw"], names["meta"]).load()
    fact = reports[-1]
    assert fact.inserted == 1000
    assert set(fact.unmatched.values()) == {0}
