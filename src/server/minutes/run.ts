import { fail, ok, type ActionResult } from "@/lib/action-result";
import { isValidYmd } from "@/lib/date-input";
import {
  DOCX_MIME,
  MINUTES_FAILED_MESSAGE,
  MINUTES_FILE_TYPES,
  MINUTES_LIMIT_MESSAGE,
  MINUTES_MAX_BYTES,
  MINUTES_MAX_CHARS,
  MINUTES_SAVE_FAILED_MESSAGE,
  MINUTES_TOO_BIG_MESSAGE,
  MINUTES_UNAVAILABLE,
  MINUTES_UNSUPPORTED_MESSAGE,
  type MinutesFileType,
  type MinutesItem,
  type MinutesSuggestionDraft,
} from "@/lib/minutes";
import {
  autofillOffered,
  effectiveLimit,
  matchContact,
  type Gate,
} from "@/server/autofill/run";
import {
  MinutesExtractionError,
  type MinutesContext,
  type MinutesExtractionResult,
  type MinutesSource,
} from "./extract";
import { WordReadError, wordToText } from "./text";

// Minutes processing, step by step (task 12.1), with every outside thing passed in so it can
// be tested. It checks the shared switch, the key and the shared monthly limit, reads the
// text, calls the service, logs the call (always, since a call costs whether or not it
// worked), turns the answer into suggestions, and saves minutes, file and suggestions in one
// go. Any failure before the save leaves nothing behind, and the save is a single database
// transaction (public.create_minutes), so it is all or nothing.

export type MinutesCallLog = {
  feature: "minutes";
  model: string;
  fileType: string;
  inputTokens: number | null;
  outputTokens: number | null;
  succeeded: boolean;
  errorCode: string | null;
};

/** What the database function stores (the uploaded file's row, when there is one). */
export type MinutesSavePlan = {
  committeeId: string;
  meetingDate: string;
  title: string;
  model: string;
  pastedText: string | null;
  document: {
    id: string;
    title: string;
    storage_path: string;
    mime_type: string;
    size_bytes: number;
  } | null;
  suggestions: MinutesSuggestionDraft[];
};

export type MinutesDeps = {
  hasApiKey: boolean;
  envLimit: number;
  today: string;
  model: string;
  /** The switch and shared count, as autofill sees them (public.autofill_gate()). */
  getGate: () => Promise<Gate | null>;
  logCall: (call: MinutesCallLog) => Promise<void>;
  extract: (
    source: MinutesSource,
    context: MinutesContext,
  ) => Promise<MinutesExtractionResult>;
  /** Saves everything atomically; returns the new minutes id, or throws. */
  save: (plan: MinutesSavePlan) => Promise<string>;
  committees: { id: string; name: string }[];
  members: { id: string; name: string }[];
};

export type MinutesInput = {
  committeeId: string;
  meetingDate: string;
  title: string;
  source:
    | { kind: "text"; text: string }
    | {
        kind: "file";
        mediaType: string;
        size: number;
        read: () => Promise<Uint8Array>;
        /** The row saved for the file, with the object already in Storage. */
        document: NonNullable<MinutesSavePlan["document"]>;
      };
};

export type MinutesProcessed = {
  minutesId: string;
  taskCount: number;
  initiativeCount: number;
};

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function validYmd(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    isValidYmd({
      year: Number(value.slice(0, 4)),
      month: Number(value.slice(5, 7)),
      day: Number(value.slice(8, 10)),
    })
  );
}

/** The model's items as rows to store: names matched to people and committees, dates checked. */
export function toSuggestionDrafts(
  items: MinutesItem[],
  deps: Pick<MinutesDeps, "members" | "committees">,
  minutes: { committeeId: string; meetingDate: string },
): MinutesSuggestionDraft[] {
  const drafts: MinutesSuggestionDraft[] = [];
  for (const item of items) {
    const title = item.title.trim().slice(0, 200);
    if (!title) continue;
    const owner = item.ownerName.trim();
    const memberId = owner ? matchContact(owner, deps.members) : "";
    const due = item.dueDate.trim();
    const wanted = norm(item.committee);
    const named = wanted
      ? deps.committees.filter((c) => norm(c.name) === wanted)
      : [];
    drafts.push({
      kind: item.kind,
      title,
      description: item.description.trim().slice(0, 5000),
      proposed_owner_member_id: memberId,
      proposed_owner_text: memberId ? "" : owner.slice(0, 200),
      // A deadline before the meeting is a misreading, not a deadline.
      proposed_due_date: validYmd(due) && due >= minutes.meetingDate ? due : "",
      committee_id: named.length === 1 ? named[0].id : minutes.committeeId,
      source_excerpt: item.sourceExcerpt.trim().slice(0, 1000),
    });
  }
  return drafts;
}

export async function runMinutes(
  deps: MinutesDeps,
  input: MinutesInput,
): Promise<ActionResult<MinutesProcessed>> {
  const gate = await deps.getGate();
  if (!gate || !autofillOffered(gate, deps.hasApiKey))
    return fail("forbidden", MINUTES_UNAVAILABLE);

  const committee = deps.committees.find((c) => c.id === input.committeeId);
  if (!committee) return fail("invalid", "Choose a committee.");
  if (!validYmd(input.meetingDate))
    return fail("invalid", "Enter the meeting date.");
  const title = input.title.trim();
  if (!title || title.length > 200)
    return fail("invalid", "Give the minutes a title of up to 200 characters.");

  const src = input.source;
  let fileType: string = "text/plain";
  if (src.kind === "file") {
    fileType = src.mediaType;
    if (!(MINUTES_FILE_TYPES as readonly string[]).includes(src.mediaType))
      return fail("invalid", MINUTES_UNSUPPORTED_MESSAGE);
    if (src.size === 0) return fail("invalid", "That file is empty.");
    if (src.size > MINUTES_MAX_BYTES)
      return fail("invalid", MINUTES_TOO_BIG_MESSAGE);
  } else if (src.text.length > MINUTES_MAX_CHARS) {
    return fail("invalid", MINUTES_TOO_BIG_MESSAGE);
  }
  if (gate.callsThisMonth >= effectiveLimit(gate.monthlyLimit, deps.envLimit))
    return fail("conflict", MINUTES_LIMIT_MESSAGE);

  // Read the text. Nothing has been sent anywhere yet.
  let source: MinutesSource;
  let pastedText: string | null = null;
  if (src.kind === "text") {
    pastedText = src.text.trim();
    if (!pastedText) return fail("invalid", "Paste the minutes' text.");
    source = { kind: "text", text: pastedText };
  } else {
    let bytes: Uint8Array;
    try {
      bytes = await src.read();
    } catch {
      return fail("not_found", "The upload didn't finish. Try again.");
    }
    const type = src.mediaType as MinutesFileType;
    if (type === "application/pdf") {
      source = { kind: "pdf", base64: Buffer.from(bytes).toString("base64") };
    } else {
      let text: string;
      try {
        text =
          type === DOCX_MIME
            ? wordToText(bytes)
            : new TextDecoder("utf-8", { fatal: false })
                .decode(bytes)
                .replace(/^﻿/, "")
                .trim();
      } catch (error) {
        return fail(
          "invalid",
          error instanceof WordReadError
            ? error.message
            : "That file couldn't be read.",
        );
      }
      if (!text)
        return fail(
          "invalid",
          "That file has no text in it. If it is a scan, upload it as a PDF.",
        );
      if (text.length > MINUTES_MAX_CHARS)
        return fail("invalid", MINUTES_TOO_BIG_MESSAGE);
      source = { kind: "text", text };
    }
  }

  let result: MinutesExtractionResult;
  try {
    result = await deps.extract(source, {
      model: deps.model,
      today: deps.today,
      meetingDate: input.meetingDate,
      committeeName: committee.name,
    });
  } catch (error) {
    const known = error instanceof MinutesExtractionError ? error : null;
    await deps
      .logCall({
        feature: "minutes",
        model: deps.model,
        fileType,
        inputTokens: known?.inputTokens ?? null,
        outputTokens: known?.outputTokens ?? null,
        succeeded: false,
        errorCode: known?.code ?? "error",
      })
      .catch(() => undefined);
    return fail("unknown", MINUTES_FAILED_MESSAGE);
  }
  await deps
    .logCall({
      feature: "minutes",
      model: deps.model,
      fileType,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      succeeded: true,
      errorCode: null,
    })
    .catch(() => undefined);

  const suggestions = toSuggestionDrafts(result.extraction.items, deps, {
    committeeId: committee.id,
    meetingDate: input.meetingDate,
  });
  try {
    const minutesId = await deps.save({
      committeeId: committee.id,
      meetingDate: input.meetingDate,
      title,
      model: deps.model,
      pastedText,
      document: src.kind === "file" ? src.document : null,
      suggestions,
    });
    return ok({
      minutesId,
      taskCount: suggestions.filter((s) => s.kind === "task").length,
      initiativeCount: suggestions.filter((s) => s.kind === "initiative")
        .length,
    });
  } catch {
    return fail("unknown", MINUTES_SAVE_FAILED_MESSAGE);
  }
}
