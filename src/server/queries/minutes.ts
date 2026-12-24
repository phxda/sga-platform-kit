import "server-only";
import { cache } from "react";
import { DOCUMENT_BUCKET } from "@/lib/documents";
import type {
  MinutesRecordRef,
  MinutesReviewData,
  MinutesSuggestionView,
} from "@/lib/minutes";
import { createClient } from "@/lib/supabase/server";
import { autofillOffered } from "@/server/autofill/run";
import { fakeExtractionEnabled } from "@/server/minutes/fake";
import { getMinutesGate, hasAutofillKey } from "@/server/queries/autofill";
import { getMaxUploadMb } from "@/server/queries/documents";
import { listCommittees } from "@/server/queries/people";

// Reads for meeting minutes (task 12.2), under the caller's session. Row security decides
// who reads which minutes: the uploader, the committee's members and Leadership. A created
// task or initiative comes back only when the reader may see that record too.

const SIGNED_URL_SECONDS = 10 * 60;
/** Titles looked up for likely duplicates per review page. */
const DUPLICATE_LIMIT = 50;

export type MinutesListRow = {
  id: string;
  title: string;
  meetingDate: string;
  status: "needs_review" | "reviewed";
  uploadedByName: string | null;
  createdAt: string;
  pending: number;
  accepted: number;
  rejected: number;
  /** Records made from the minutes, in the order they appear. */
  records: (MinutesRecordRef & { suggestionId: string })[];
};

type CreatedRaw = { ref: string; title: string } | null;

function recordOf(
  type: "initiative" | "task",
  raw: CreatedRaw,
): MinutesRecordRef | null {
  return raw ? { type, ref: raw.ref, title: raw.title } : null;
}

/** A committee's minutes, newest meeting first. */
export async function listCommitteeMinutes(
  committeeId: string,
): Promise<MinutesListRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meeting_minutes")
    .select(
      "id, title, meeting_date, status, created_at, uploader:members!meeting_minutes_uploaded_by_fkey(display_name), minutes_suggestions(id, status, sort_order, tasks(ref, title), initiatives(ref, title))",
    )
    .eq("committee_id", committeeId)
    .order("meeting_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(`meeting_minutes: ${error.message}`);
  return (data ?? []).map((row) => {
    const suggestions = [...row.minutes_suggestions].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    const records: MinutesListRow["records"] = [];
    for (const s of suggestions) {
      const made =
        recordOf("task", s.tasks) ?? recordOf("initiative", s.initiatives);
      if (made) records.push({ ...made, suggestionId: s.id });
    }
    const count = (status: string) =>
      suggestions.filter((s) => s.status === status).length;
    return {
      id: row.id,
      title: row.title,
      meetingDate: row.meeting_date,
      status: row.status,
      uploadedByName: row.uploader?.display_name ?? null,
      createdAt: row.created_at,
      pending: count("pending"),
      accepted: count("accepted"),
      rejected: count("rejected"),
      records,
    };
  });
}

export type MinutesExportRow = MinutesListRow & { committeeName: string };

/** Most minutes one export holds. */
const EXPORT_ROWS = 2000;

/**
 * Every set of minutes the caller may read (row security decides), newest meeting first,
 * optionally for one committee. Nothing for someone who reads none.
 */
export async function listMinutesForExport(
  committeeId?: string,
): Promise<MinutesExportRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("meeting_minutes")
    .select(
      "id, title, meeting_date, status, created_at, committees(name), uploader:members!meeting_minutes_uploaded_by_fkey(display_name), minutes_suggestions(id, status, sort_order, tasks(ref, title), initiatives(ref, title))",
    )
    .order("meeting_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(EXPORT_ROWS);
  if (committeeId) query = query.eq("committee_id", committeeId);
  const { data, error } = await query;
  if (error) throw new Error(`meeting_minutes: ${error.message}`);
  return (data ?? []).map((row) => {
    const suggestions = [...row.minutes_suggestions].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    const records: MinutesListRow["records"] = [];
    for (const s of suggestions) {
      const made =
        recordOf("task", s.tasks) ?? recordOf("initiative", s.initiatives);
      if (made) records.push({ ...made, suggestionId: s.id });
    }
    const count = (status: string) =>
      suggestions.filter((s) => s.status === status).length;
    return {
      id: row.id,
      title: row.title,
      meetingDate: row.meeting_date,
      status: row.status,
      uploadedByName: row.uploader?.display_name ?? null,
      createdAt: row.created_at,
      pending: count("pending"),
      accepted: count("accepted"),
      rejected: count("rejected"),
      records,
      committeeName: row.committees?.name ?? "",
    };
  });
}

export type MyPendingMinutes = {
  id: string;
  title: string;
  meetingDate: string;
  committeeName: string;
  pending: number;
};

/**
 * Minutes this member uploaded that still have suggestions waiting for a decision (My
 * Work). Only the uploader's own: other readers of the minutes are not nagged.
 */
export async function listMyPendingMinutes(
  memberId: string,
): Promise<MyPendingMinutes[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meeting_minutes")
    .select(
      "id, title, meeting_date, committees(name), minutes_suggestions(status)",
    )
    .eq("uploaded_by", memberId)
    .eq("status", "needs_review")
    .order("meeting_date", { ascending: false })
    .limit(50);
  if (error) throw new Error(`meeting_minutes: ${error.message}`);
  return (data ?? [])
    .map((m) => ({
      id: m.id,
      title: m.title,
      meetingDate: m.meeting_date,
      committeeName: m.committees?.name ?? "",
      pending: m.minutes_suggestions.filter((s) => s.status === "pending")
        .length,
    }))
    .filter((m) => m.pending > 0);
}

/** One set of minutes with its suggestions, or null when it doesn't exist or isn't readable. */
export async function getMinutesReview(
  id: string,
): Promise<MinutesReviewData | null> {
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("meeting_minutes")
    .select(
      "id, title, meeting_date, status, created_at, committee_id, pasted_text, committees(name), uploader:members!meeting_minutes_uploaded_by_fkey(display_name), documents(title, storage_path)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`meeting_minutes: ${error.message}`);
  if (!row) return null;

  const { data: items, error: itemsError } = await supabase
    .from("minutes_suggestions")
    .select(
      "id, kind, title, description, proposed_owner_member_id, proposed_owner_text, proposed_due_date, committee_id, source_excerpt, status, sort_order, committees(name), decider:members!minutes_suggestions_decided_by_fkey(display_name), tasks(ref, title), initiatives(ref, title)",
    )
    .eq("minutes_id", id)
    .order("sort_order");
  if (itemsError) throw new Error(`minutes_suggestions: ${itemsError.message}`);

  const pending = (items ?? []).filter((s) => s.status === "pending");
  const duplicates = await findDuplicates(pending.map((s) => s.title));

  let source: MinutesReviewData["source"] = { kind: "text" };
  if (row.documents) {
    const path = row.documents.storage_path;
    const signed = path
      ? await supabase.storage
          .from(DOCUMENT_BUCKET)
          .createSignedUrl(path, SIGNED_URL_SECONDS)
      : null;
    source = {
      kind: "file",
      fileName: path?.split("/").pop() ?? row.documents.title,
      url: signed?.data?.signedUrl ?? null,
    };
  }

  const suggestions: MinutesSuggestionView[] = (items ?? []).map((s) => ({
    id: s.id,
    kind: s.kind,
    title: s.title,
    description: s.description,
    ownerMemberId: s.proposed_owner_member_id,
    ownerText: s.proposed_owner_text,
    dueDate: s.proposed_due_date,
    committeeId: s.committee_id,
    committeeName: s.committees?.name ?? null,
    sourceExcerpt: s.source_excerpt,
    status: s.status,
    created: recordOf("task", s.tasks) ?? recordOf("initiative", s.initiatives),
    decidedByName: s.decider?.display_name ?? null,
    duplicates:
      s.status === "pending"
        ? (duplicates.get(s.title) ?? []).map((d) => d)
        : [],
  }));

  return {
    id: row.id,
    title: row.title,
    meetingDate: row.meeting_date,
    status: row.status,
    committeeId: row.committee_id,
    committeeName: row.committees?.name ?? "",
    uploadedByName: row.uploader?.display_name ?? null,
    createdAt: row.created_at,
    source,
    suggestions,
  };
}

/**
 * Open initiatives and tasks whose title is a close match for each title, by trigram
 * similarity (public.similar_open_records, under the caller's row security). A failed
 * lookup is not worth failing the page for: the review simply shows no warnings.
 */
async function findDuplicates(
  titles: string[],
): Promise<Map<string, (MinutesRecordRef & { statusLabel: string })[]>> {
  const out = new Map<string, (MinutesRecordRef & { statusLabel: string })[]>();
  const wanted = [...new Set(titles)].slice(0, DUPLICATE_LIMIT);
  if (wanted.length === 0) return out;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("similar_open_records", {
    p_titles: wanted,
  });
  if (error) return out;
  for (const match of data ?? []) {
    const title = wanted[match.idx - 1];
    if (title === undefined) continue;
    const list = out.get(title) ?? [];
    list.push({
      type: match.record_type === "task" ? "task" : "initiative",
      ref: match.ref,
      title: match.title,
      statusLabel: match.status_label,
    });
    out.set(title, list);
  }
  return out;
}

/** The key is set, or (end-to-end tests in a local environment) the stand-in is on. */
export function hasMinutesKey(): boolean {
  return hasAutofillKey() || fakeExtractionEnabled();
}

/** Whether minutes can be processed now, so "Upload minutes" is worth offering. */
export const minutesOffered = cache(
  async (): Promise<boolean> =>
    hasMinutesKey() && autofillOffered(await getMinutesGate(), true),
);

export type MinutesUploadData = {
  committees: { id: string; name: string }[];
  maxUploadMb: number;
  /** False when the shared AI switch is off or no key is set. */
  available: boolean;
};

/** What the upload screen needs: the committees, the file size limit, and whether it is on. */
export async function getMinutesUploadData(): Promise<MinutesUploadData> {
  const [committees, maxUploadMb, available] = await Promise.all([
    listCommittees(),
    getMaxUploadMb(),
    minutesOffered(),
  ]);
  return {
    committees: committees.map((c) => ({ id: c.id, name: c.name })),
    maxUploadMb,
    available,
  };
}
