export function parseCsv(text: string): (string | null)[][];
export function unprotect<T extends string | null>(cell: T): T;
export function importTermExport(options: {
  zipPath: string;
  db: string;
  container?: string;
  replace?: boolean;
}): {
  manifest: {
    schemaVersion: number;
    files: {
      file: string;
      table: string | null;
      rows: number;
      derived: boolean;
    }[];
    documents: { id: string; status: string; file: string | null }[];
    totals: { tables: number; rows: number; documents: number };
  };
  counts: Record<string, number>;
};
