# M9 KPI Target Schema Specification: `kpi_northwind_star`

**Task:** M9W32T3 · **Owner:** Abdalla · **Date:** 28 December 2026, changed 29 and 30 December
**Purpose:** The one written spec for the second measurement of the warehouse schema
automation KPI (M9W33T2). It is committed **before** either half starts.
Both halves build exactly this schema: the generated half with a JSON definition and the
generator, the manual half with `CREATE TABLE` statements written by hand.

**Target:** generated time is at most 20% of manual time.
**Result goes to:** `docs/planning/m9_kpi_validation.md` Section 3.

## 1. What Changed Since M8

The first measurement (`m8_kpi_validation.md` Section 1) was not met, at 0.327 or more.

| Topic | M8 | Now |
|---|---|---|
| Source | 3 invented tables, 11 columns | 4 tables of a public sample database, 46 columns |
| Column types in the definition | typed by hand | may be left out; the generator reads them from the source |
| Definition format | not documented | `warehouse_definition_guide.md`, read and practised beforehand |
| Start point | changed to a template during the run | empty files, not changed |
| Times | two of four missing | saved to a log file; the end line is written by the run command |
| Equality check | keys, columns and types | the same, plus identity columns and unique rules |

**Why Northwind.** Its tables were designed by others, for another purpose. So nobody can
say that the number of columns was chosen to help the generator. All columns of the four
tables are used.

**What to expect.** A trial solution was made to test this spec; the person who does the
run has not seen it. Its definition has about 56% as many characters as its SQL. Characters
are not time, but this suggests that 20% is hard to reach. The tables are **not** made wider
because of it.

## 2. Source

PostgreSQL, connection `pg-main`, schema `northwind`. `m9_kpi_source_tables.sql` creates the
four tables, empty. They are not part of the CDC publication.

| Table | Columns (primary key in bold) |
|---|---|
| `orders` (14) | **`order_id`** `smallint`, `customer_id` `varchar(5)`, `employee_id` `smallint`, `order_date` `date`, `required_date` `date`, `shipped_date` `date`, `ship_via` `smallint`, `freight` `real`, `ship_name` `varchar(40)`, `ship_address` `varchar(60)`, `ship_city` `varchar(15)`, `ship_region` `varchar(15)`, `ship_postal_code` `varchar(10)`, `ship_country` `varchar(15)` |
| `customers` (11) | **`customer_id`** `varchar(5)`, `company_name` `varchar(40)`, `contact_name` `varchar(30)`, `contact_title` `varchar(30)`, `address` `varchar(60)`, `city` `varchar(15)`, `region` `varchar(15)`, `postal_code` `varchar(10)`, `country` `varchar(15)`, `phone` `varchar(24)`, `fax` `varchar(24)` |
| `employees` (18) | **`employee_id`** `smallint`, `last_name` `varchar(20)`, `first_name` `varchar(10)`, `title` `varchar(30)`, `title_of_courtesy` `varchar(25)`, `birth_date` `date`, `hire_date` `date`, `address` `varchar(60)`, `city` `varchar(15)`, `region` `varchar(15)`, `postal_code` `varchar(10)`, `country` `varchar(15)`, `home_phone` `varchar(24)`, `extension` `varchar(4)`, `photo` `bytea`, `notes` `text`, `reports_to` `smallint`, `photo_path` `varchar(255)` |
| `shippers` (3) | **`shipper_id`** `smallint`, `company_name` `varchar(40)`, `phone` `varchar(24)` |

## 3. Target

The business wants to analyse **freight cost** by customer, employee, shipper and order date.
Past orders must stay with the city the customer was in, and the title the employee had, at
that time.

Name `kpi_northwind_star`, version 1: 5 tables, 66 columns. **Every source column is kept.**

| Target table | Built from | Business key | Detail |
|---|---|---|---|
| `fact_nw_orders` | `northwind.orders` | `order_id` | measure `freight`; `customer_id` → `dim_nw_customer`, `employee_id` → `dim_nw_employee`, `ship_via` → `dim_nw_shipper`, `order_date` → `dim_nw_order_date` |
| `dim_nw_customer` | `northwind.customers` | `customer_id` | SCD Type 2, `city` tracked |
| `dim_nw_employee` | `northwind.employees` | `employee_id` | SCD Type 2, `title` tracked |
| `dim_nw_shipper` | `northwind.shippers` | `shipper_id` | SCD Type 1 |
| `dim_nw_order_date` | `order_date` of the fact | generated | derived date dimension |

**Personal data (KVKK/GDPR).** `fact_nw_orders`, `dim_nw_customer` and `dim_nw_employee`: yes,
legal basis `Contract`, retention 3650 days. `dim_nw_shipper` and `dim_nw_order_date`: no.
These values belong in the definition only, because plain SQL has no place for them. They are
extra work for the generated half.

## 4. Warehouse Rules

The generator applies these by itself. The manual half must apply them by hand.

| Rule | Detail |
|---|---|
| Schema | generated half → `dw`; manual half → `dw_manual_m9` |
| Surrogate key name | `dim_<x>` → `<x>_key`, so `dim_nw_customer` → `nw_customer_key` |
| Surrogate key, sourced dimension | `BIGINT GENERATED ALWAYS AS IDENTITY`, the primary key |
| Surrogate key, date dimension | `INTEGER`, the primary key, not identity |
| Types | `smallint` → `INTEGER`; `real` → `NUMERIC`, with no precision; `varchar(n)`, `date`, `text` and `bytea` stay the same |
| Nullability | the business key is `NOT NULL`; every other source column is nullable, even where the source says `NOT NULL` |
| Type 2 dimension | after the source columns: `valid_from TIMESTAMPTZ NOT NULL`, `valid_to TIMESTAMPTZ`, `is_current BOOLEAN NOT NULL`; a unique index on the business key `WHERE is_current` |
| Type 1 dimension | `UNIQUE` on the business key |
| Date dimension | key, `full_date DATE`, then `year`, `quarter`, `month`, `day`, `day_of_week`, all `INTEGER`; all `NOT NULL`; `UNIQUE` on `full_date` |
| Fact | primary key = its business key; no surrogate key; one foreign-key column per dimension, with that dimension's key name and type, nullable, `REFERENCES` that key |

Column order and index names are free.

## 5. Rules of the Run

1. **Who and in which order.** Abdalla does both halves on the same day and the same computer:
   **generated first, then manual.** The second half profits from knowing the schema already,
   so this order helps the manual half, not the generator.
2. **Before the run** this spec may be read. No part of either file may be
   written or drafted, on paper either. Practice uses other tables.
3. **Empty files, typed by hand.** Nothing is pasted into either file: not from this spec,
   the guide, older definitions, SQL files or the other half. The commands in Section 6 may
   be pasted.
4. **Only this spec may be open.** The definition guide, the PostgreSQL manual, other project
   files and `\d` on the source tables stay closed in both halves.
5. **No help.** Autocomplete, snippets, code generation and help from anyone are off. The same
   editor is used for both halves.
6. **The clock** starts just before the first keystroke and ends when the five tables exist
   without errors. It does not stop for errors, thinking or breaks. If a start line is written
   twice, the first one counts.
7. **A difference found later** (Section 7) is corrected by the half at fault, and that half's
   clock resumes. Both times are recorded: to the first run without errors, and to the correct
   result. **The KPI uses the second.**
8. **One attempt.** No half is restarted because it goes badly. A run is invalid only if a
   time line is missing or the computer or Docker fails. It stays in the record with its
   reason.
9. **Pass rule:** generated time ≤ 0.20 of manual time. The ratio is recorded unrounded.
   Met or not met, nothing in between.

**A limit of this test.** Many engineers would paste the column list instead of typing it.
That would make the manual half faster and the ratio worse for SUBOP. The record says this
beside the result.

## 6. Commands

All in **one** Git Bash window, from the repository root. The generator needs the `.env` file.

### 6.1 Prepare, Not Timed

```bash
git status --short && git log -1 --oneline      # clean tree; record the commit
docker compose start postgres

# must print [{'ok': 1}] twice; if not: docker compose restart postgres, then try again
python -c "
from services.warehouse.schema_generator import _load_dotenv
from services.etl_engine.connection_resolver import resolve_connection
_load_dotenv()
for ref in ('pg-main', 'dw-main'):
    print([dict(r) for r in resolve_connection('postgresql', ref)[0].execute_query('SELECT 1 AS ok')])"

LOG=docs/planning/m9_kpi_run_log.txt
JSON=services/warehouse/definitions/kpi_northwind_star.json
SQL=docs/planning/m9_kpi_manual_ddl.sql
set -o pipefail
stamp() { echo "$1: $(date -u '+%Y-%m-%d %H:%M:%S.%3N') UTC" | tee -a "$LOG"; }
db() { docker compose exec -T postgres psql -U subop -d subop -v ON_ERROR_STOP=1 "$@"; }

db -1 < docs/planning/m9_kpi_source_tables.sql
db -c "CREATE SCHEMA dw_manual_m9"
: > "$JSON"; : > "$SQL"                          # two empty files
git log -1 --oneline | tee -a "$LOG"

# must print 0: none of the five tables exists yet
db -tAc "SELECT count(*) FROM pg_tables WHERE tablename LIKE '%\_nw\_%'"
```

### 6.2 Generated Half

```bash
stamp "generated start"
notepad "$(cygpath -w "$JSON")"
```

Write the definition, save it and close Notepad. Then run this, and again after
each correction. The end line is written only when the run succeeds:

```bash
python -m services.warehouse.schema_generator "$JSON" 2>&1 | tee -a "$LOG" && stamp "generated end"
```

### 6.3 Manual Half

```bash
stamp "manual start"
notepad "$(cygpath -w "$SQL")"
```

Write the SQL, save it and close Notepad. Leave out `BEGIN` and `COMMIT`: `-1` already makes
it one transaction, so a failed run leaves nothing behind. Leave out `CREATE SCHEMA` too: it
was done in 6.1. Then run this, and again after each correction. The end line is written only
when the five tables exist, so an unsaved file cannot end the clock:

```bash
db -1 < "$SQL" 2>&1 | tee -a "$LOG" \
  && [ "$(db -tAc "SELECT count(*) FROM pg_tables WHERE schemaname = 'dw_manual_m9'")" = 5 ] \
  && stamp "manual end" || echo "NO END TIME: the five tables are not there yet"
```

## 7. Check After Both Halves

```bash
python -m services.warehouse.schema_compare dw dw_manual_m9 \
  fact_nw_orders dim_nw_customer dim_nw_employee dim_nw_shipper dim_nw_order_date 2>&1 | tee -a "$LOG"
```

The result is correct when all three are true:

1. the output says `RESULT: IDENTICAL`;
2. there is **no** "For information" list below it, so identity columns and unique rules match;
3. the personal data values, SCD types and tracked columns in the definition match Section 3.

If not, compare both sides with Sections 3 and 4 to find the half at fault. Empty **only that
half**, then resume its clock with `stamp "generated resume"` or `stamp "manual resume"`,
correct the file, and use the run command of Section 6 again.

```bash
# generated half: removes only the tables and registry row of this KPI
db -1 -c "DROP TABLE dw.fact_nw_orders, dw.dim_nw_customer, dw.dim_nw_employee, dw.dim_nw_shipper, dw.dim_nw_order_date" \
      -c "DELETE FROM dw_meta.schema_registry WHERE schema_id = 'kpi_northwind_star'"

# manual half
db -1 -c "DROP SCHEMA dw_manual_m9 CASCADE" -c "CREATE SCHEMA dw_manual_m9"
```

## 8. No Second Person

**Decided 29 December:** this run has no second person. Nobody else reviews this spec for
fairness, and nobody else confirms the times. The M8 record had planned a second person for
the times (`m8_kpi_validation.md` Section 1.7). Without one the result is easier to question,
and the record says so.

A change to this spec is allowed only before the run. It is committed, and the record says
what changed.

**What takes its place:**

1. The run commands write the end lines, and only when the tables exist. So an end time
   cannot be forgotten, or written too early.
2. `m9_kpi_run_log.txt` and both files are committed on the day of the run, unedited.
3. Anyone can check four things later, from the repository alone:
   - `generated start`, `generated end`, `manual start` and `manual end` all exist;
   - they are in that order, on the same day;
   - they give the recorded seconds, including any `resume` lines;
   - this spec was committed before `generated start`.

**Known effects on fairness,** so that a reader can judge them:

| Rule | Helps |
|---|---|
| Generated half first (Section 5, rule 1) | manual half |
| Everything typed by hand (rule 3) | generated half |
| Personal data values only in the definition (Section 3) | manual half |
| Only this spec open (rule 4): it lists the SQL rules, but not the definition format | manual half |

## 9. What the Record Holds

The commit, the log file, both files, each half's seconds (first run and correct result), the
ratio and the output of Section 7. It also says that:

- Abdalla did both halves, in which order, and practised both on other tables with guidance;
- the advisor's agreement to this spec was not obtained beforehand; the M9 report says so;
- nobody else reviewed this spec or checked the times (Section 8);
- the limit in Section 5 applies.
