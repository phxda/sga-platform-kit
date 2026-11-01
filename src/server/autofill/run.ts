import {
  AUTOFILL_FAILED_MESSAGE,
  AUTOFILL_LIMIT_MESSAGE,
  AUTOFILL_MAX_BYTES,
  AUTOFILL_UNAVAILABLE,
  type AutofillFileType,
  type AutofillSuggestion,
  AUTOFILL_FILE_TYPES,
} from "@/lib/autofill";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import type { Extraction } from "@/lib/autofill";
import { isValidYmd } from "@/lib/date-input";
import { ExtractionError, type ExtractionResult } from "./extract";

// Autofill, step by step (task 9.1), with every outside thing passed in so it can be tested:
// checks the switch, the key and the monthly limit, calls the service, logs the call, and
// turns the answer into suggestions. It never saves anything.

export type Gate = {
  enabled: boolean;
  /** The Settings limit; null means use the environment default. */
  monthlyLimit: number | null;
  callsThisMonth: number;
};

export type CallLog = {
  fileType: string;
  inputTokens: number | null;
  outputTokens: number | null;
  succeeded: boolean;
  errorCode: string | null;
};

export type AutofillDeps = {
  hasApiKey: boolean;
  envLimit: number;
  today: string;
  getGate: () => Promise<Gate | null>;
  logCall: (call: CallLog) => Promise<void>;
  extract: (
    file: { mediaType: AutofillFileType; base64: string },
    today: string,
  ) => Promise<ExtractionResult>;
  contacts: { id: string; name: string }[];
  channels: { id: string; kind: string | null; isDefault: boolean }[];
};

export function effectiveLimit(setting: number | null, envLimit: number) {
  if (setting) return setting;
  return Number.isFinite(envLimit) && envLimit > 0 ? envLimit : 1000;
}

/** Autofill is offered only when the switch is on and a key is set. */
export function autofillOffered(gate: Gate | null, hasApiKey: boolean) {
  return Boolean(gate?.enabled && hasApiKey);
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The contact whose name matches the one named in the file, only when it is unambiguous. */
export function matchContact(
  name: string,
  contacts: { id: string; name: string }[],
): string {
  const wanted = norm(name);
  if (!wanted) return "";
  const exact = contacts.filter((c) => norm(c.name) === wanted);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return "";
  const parts = wanted.split(" ");
  if (parts.length < 2) return "";
  const loose = contacts.filter((c) => {
    const have = norm(c.name).split(" ");
    return (
      parts[0] === have[0] && parts[parts.length - 1] === have[have.length - 1]
    );
  });
  return loose.length === 1 ? loose[0].id : "";
}

export function toSuggestion(
  extraction: Extraction,
  deps: Pick<AutofillDeps, "contacts" | "channels" | "today">,
): AutofillSuggestion {
  const channel =
    deps.channels.find((c) => c.kind === extraction.channel && c.isDefault) ??
    deps.channels.find((c) => c.kind === extraction.channel);
  const date = extraction.date.trim();
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    isValidYmd({
      year: Number(date.slice(0, 4)),
      month: Number(date.slice(5, 7)),
      day: Number(date.slice(8, 10)),
    }) &&
    date <= deps.today;
  const time = extraction.time.trim();
  return {
    contactId: matchContact(extraction.senderName, deps.contacts),
    contactHint: [extraction.senderName, extraction.senderOrganization]
      .map((s) => s.trim())
      .filter(Boolean)
      .join(", "),
    channelId: channel?.id ?? "",
    subject: extraction.subject.trim().slice(0, 200),
    summary: extraction.summary.trim().slice(0, 20000),
    occurredOn: validDate ? date : "",
    occurredTime:
      validDate && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : "",
  };
}

export async function runAutofill(
  deps: AutofillDeps,
  file: { mediaType: string; size: number; base64: () => Promise<string> },
): Promise<ActionResult<AutofillSuggestion>> {
  const gate = await deps.getGate();
  if (!gate || !autofillOffered(gate, deps.hasApiKey))
    return fail("forbidden", AUTOFILL_UNAVAILABLE);
  if (!(AUTOFILL_FILE_TYPES as readonly string[]).includes(file.mediaType))
    return fail(
      "invalid",
      "Use a PNG, JPEG, WebP or GIF screenshot, or a PDF.",
    );
  if (file.size === 0) return fail("invalid", "That file is empty.");
  if (file.size > AUTOFILL_MAX_BYTES)
    return fail("invalid", "Keep the file under 10 MB.");
  if (gate.callsThisMonth >= effectiveLimit(gate.monthlyLimit, deps.envLimit))
    return fail("conflict", AUTOFILL_LIMIT_MESSAGE);

  const mediaType = file.mediaType as AutofillFileType;
  try {
    const result = await deps.extract(
      { mediaType, base64: await file.base64() },
      deps.today,
    );
    await deps.logCall({
      fileType: mediaType,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      succeeded: true,
      errorCode: null,
    });
    return ok(toSuggestion(result.extraction, deps));
  } catch (error) {
    const known = error instanceof ExtractionError ? error : null;
    await deps
      .logCall({
        fileType: mediaType,
        inputTokens: known?.inputTokens ?? null,
        outputTokens: known?.outputTokens ?? null,
        succeeded: false,
        errorCode: known?.code ?? "error",
      })
      .catch(() => undefined);
    return fail("unknown", AUTOFILL_FAILED_MESSAGE);
  }
}
