CREATE TABLE dw_manual_m9.dim_nw_customer (
    nw_customer_key BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id VARCHAR(5) NOT NULL,
    company_name VARCHAR(40),
    contact_name VARCHAR(30),
    contact_title VARCHAR(30),
    address VARCHAR(60),
    city VARCHAR(15),
    region VARCHAR(15),
    postal_code VARCHAR(10),
    country VARCHAR(15),
    phone VARCHAR(24),
    fax VARCHAR(24),
    valid_from TIMESTAMPTZ NOT NULL,
    valid_to TIMESTAMPTZ,
    is_current BOOLEAN NOT NULL
);

CREATE UNIQUE INDEX ON dw_manual_m9.dim_nw_customer (customer_id) WHERE is_current;

CREATE TABLE dw_manual_m9.dim_nw_employee (
    nw_employee_key BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    employee_id INTEGER NOT NULL,
    last_name VARCHAR(20),
    first_name VARCHAR(10),
    title VARCHAR(30),
    title_of_courtesy VARCHAR(25),
    birth_date DATE,
    hire_date DATE,
    address VARCHAR(60),
    city VARCHAR(15),
    region VARCHAR(15),
    postal_code VARCHAR(10),
    country VARCHAR(15),
    home_phone VARCHAR(24),
    extension VARCHAR(4),
    photo BYTEA,
    notes TEXT,
    reports_to INTEGER,
    photo_path VARCHAR(255),
    valid_from TIMESTAMPTZ NOT NULL,
    valid_to TIMESTAMPTZ,
    is_current BOOLEAN NOT NULL
);

CREATE UNIQUE INDEX ON dw_manual_m9.dim_nw_employee (employee_id) WHERE is_current;

CREATE TABLE dw_manual_m9.dim_nw_shipper (
    nw_shipper_key BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipper_id INTEGER NOT NULL UNIQUE,
    company_name VARCHAR(40),
    phone VARCHAR(24)
);

CREATE TABLE dw_manual_m9.dim_nw_order_date (
    nw_order_date_key INTEGER PRIMARY KEY,
    full_date DATE NOT NULL UNIQUE,
    year INTEGER NOT NULL,
    quarter INTEGER NOT NULL,
    month INTEGER NOT NULL,
    day INTEGER NOT NULL,
    day_of_week INTEGER NOT NULL
);

CREATE TABLE dw_manual_m9.fact_nw_orders (
    order_id INTEGER PRIMARY KEY,
    customer_id VARCHAR(5),
    employee_id INTEGER,
    order_date DATE,
    required_date DATE,
    shipped_date DATE,
    ship_via INTEGER,
    freight NUMERIC,
    ship_name VARCHAR(40),
    ship_address VARCHAR(60),
    ship_city VARCHAR(15),
    ship_region VARCHAR(15),
    ship_postal_code VARCHAR(10),
    ship_country VARCHAR(15),
    nw_customer_key BIGINT REFERENCES dw_manual_m9.dim_nw_customer (nw_customer_key),
    nw_employee_key BIGINT REFERENCES dw_manual_m9.dim_nw_employee (nw_employee_key),
    nw_shipper_key BIGINT REFERENCES dw_manual_m9.dim_nw_shipper (nw_shipper_key),
    nw_order_date_key INTEGER REFERENCES dw_manual_m9.dim_nw_order_date (nw_order_date_key)
);