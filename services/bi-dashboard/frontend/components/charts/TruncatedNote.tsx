// services/bi-dashboard/frontend/components/charts/TruncatedNote.tsx
// "Showing the first N rows" - only when the API cut the result (truncated).
import { useT } from "../../src/i18n/LanguageProvider";
import type { QueryResult } from "./chartTypes";

interface TruncatedNoteProps {
  result: QueryResult;
}

export default function TruncatedNote({ result }: TruncatedNoteProps) {
  const { t } = useT();
  if (!result.truncated) return null;

  return (
    <p
      style={{
        margin: "8px 0 0",
        fontSize: 12,
        color: "var(--color-text-muted)",
      }}
    >
      {t("bi_truncated_note").replace("{n}", String(result.rows.length))}
    </p>
  );
}
