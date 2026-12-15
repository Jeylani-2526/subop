import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import HomePage from "../HomePage";
import PipelinesPage from "../PipelinesPage";
import QualityPage from "../QualityPage";
import LineagePage from "../LineagePage";
import CatalogPage from "../CatalogPage";
import ReportsPage from "../ReportsPage";
import AdminPage from "../AdminPage";
import UsersPage from "../UsersPage";
import WarehousePage from "../WarehousePage";
import CDCPage from "../CDCPage";

// Loaded on demand, so other pages do not download the chart library.
const DashboardBuilderPage = lazy(() => import("../DashboardBuilderPage"));

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/pipelines" element={<PipelinesPage />} />
        <Route path="/quality" element={<QualityPage />} />
        <Route path="/lineage" element={<LineagePage />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/builder" element={<Suspense key="builder-new" fallback={null}><DashboardBuilderPage /></Suspense>} />
        <Route path="/reports/builder/:id" element={<Suspense key="builder-saved" fallback={null}><DashboardBuilderPage /></Suspense>} />
        <Route path="/warehouse" element={<WarehousePage />} />
        <Route path="/cdc" element={<CDCPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/users" element={<UsersPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
