# Module 6 — BI Dashboard & Analytics

**Status:** 🚧 In progress — M9 (1 Dec – 28 Dec 2026)  
**Owner:** Beyza

## Description

Self-service dashboard builder that non-technical users can operate to create
charts, reports, and analytical views from warehouse data.

## Sub-modules

| Sub-module | Path | Description |
|-----------|------|-------------|
| Frontend | `frontend/` | React, TypeScript, Vite and ECharts dashboard UI |
| Backend | `backend/` | BI backend documentation |

## Implemented Features

- Dashboard builder integrated with the live BI Query API.
- Dashboard saving, listing, and reopening.
- Bar, line, pie, table, and KPI chart components.
- Overview trend lines based on real KPI values.
- Shared chart types and reusable chart components.
- Locale-aware number formatting.
- English and Turkish language support.

## KPI Target

A user with no SQL knowledge creates a working dashboard in under 15 minutes.

## Architecture

The BI layer queries PostgreSQL directly without a separate analytical engine.

The frontend uses reusable chart components and API clients to connect the
dashboard builder to backend services.

The UI shell developed during M5–M8 provides the foundation for the M9
integration and feature development.