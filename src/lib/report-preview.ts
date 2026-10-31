import type { ReportResult } from "@/lib/schemas/report-definition";

/**
 * A report result as the browser receives it: the record ids behind each group and count
 * stay on the server (exports in task 7.3 use them); the row's own id and ref remain, for
 * links.
 */
export type PreviewResult = Omit<ReportResult, "rows"> & {
  rows: {
    id?: string;
    ref?: string | null;
    v: unknown[];
    k: (string | null)[];
  }[];
};

export function toPreview(result: ReportResult): PreviewResult {
  return {
    ...result,
    rows: result.rows.map((row) => ({
      ...(row.id ? { id: row.id } : {}),
      ...(row.ref !== undefined ? { ref: row.ref } : {}),
      v: row.v,
      k: row.k,
    })),
  };
}
