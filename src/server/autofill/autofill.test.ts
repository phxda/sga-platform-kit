import { describe, expect, it, vi } from "vitest";
import { AUTOFILL_LIMIT_MESSAGE, AUTOFILL_UNAVAILABLE } from "@/lib/autofill";
import {
  ExtractionError,
  extractCommunication,
  type AutofillClient,
} from "./extract";
import { runAutofill, type AutofillDeps, type Gate } from "./run";

// The AI service is mocked everywhere: no test makes a network call or needs a key.

const SAMPLE_EMAIL = {
  senderName: "Dev Holm",
  senderOrganization: "Dining Services",
  channel: "email" as const,
  date: "2026-09-17",
  time: "09:15",
  subject: "Late-night dining hours",
  summary:
    "Dev confirmed Dining Services can extend Brody Cafe hours to 1 a.m. from October 1 and asked SGA for a headcount by Friday.",
};

const png = { mediaType: "image/png", size: 1000, base64: async () => "AAAA" };

function deps(over: Partial<AutofillDeps> = {}, gate: Gate | null = null) {
  const logged: unknown[] = [];
  const base: AutofillDeps = {
    hasApiKey: true,
    envLimit: 1000,
    today: "2026-09-20",
    getGate: async () =>
      gate ?? { enabled: true, monthlyLimit: 3, callsThisMonth: 0 },
    logCall: async (c) => void logged.push(c),
    extract: vi.fn(async () => ({
      extraction: SAMPLE_EMAIL,
      inputTokens: 1200,
      outputTokens: 150,
    })),
    contacts: [
      { id: "c1", name: "Dev Holm" },
      { id: "c2", name: "Rae Park" },
    ],
    channels: [
      { id: "ch-email", kind: "email", isDefault: true },
      { id: "ch-meet", kind: "meeting", isDefault: false },
    ],
    ...over,
  };
  return { d: base, logged };
}

describe("runAutofill", () => {
  it("fills contact, date, subject and summary from a sample email, and logs tokens", async () => {
    const { d, logged } = deps();
    const result = await runAutofill(d, png);
    expect(result).toEqual({
      ok: true,
      data: {
        contactId: "c1",
        contactHint: "Dev Holm, Dining Services",
        channelId: "ch-email",
        subject: "Late-night dining hours",
        summary: SAMPLE_EMAIL.summary,
        occurredOn: "2026-09-17",
        occurredTime: "09:15",
      },
    });
    expect(logged).toEqual([
      {
        fileType: "image/png",
        inputTokens: 1200,
        outputTokens: 150,
        succeeded: true,
        errorCode: null,
      },
    ]);
  });

  it("leaves the contact blank when the name matches nobody or more than one", async () => {
    const stranger = deps({
      extract: async () => ({
        extraction: { ...SAMPLE_EMAIL, senderName: "Someone New" },
        inputTokens: 1,
        outputTokens: 1,
      }),
    });
    const r = await runAutofill(stranger.d, png);
    expect(r.ok && r.data.contactId).toBe("");
    const twins = deps({
      contacts: [
        { id: "a", name: "Dev Holm" },
        { id: "b", name: "dev holm" },
      ],
    });
    const t = await runAutofill(twins.d, png);
    expect(t.ok && t.data.contactId).toBe("");
  });

  it("ignores dates in the future or that do not exist", async () => {
    for (const date of ["2027-01-01", "2026-02-31", "yesterday"]) {
      const { d } = deps({
        extract: async () => ({
          extraction: { ...SAMPLE_EMAIL, date },
          inputTokens: 1,
          outputTokens: 1,
        }),
      });
      const r = await runAutofill(d, png);
      expect(r.ok && r.data.occurredOn).toBe("");
    }
  });

  it("a failed call returns an error, logs it as failed, and fills nothing", async () => {
    const { d, logged } = deps({
      extract: async () => {
        throw new ExtractionError("x", "api_500");
      },
    });
    const r = await runAutofill(d, png);
    expect(r.ok).toBe(false);
    expect(logged).toEqual([
      {
        fileType: "image/png",
        inputTokens: null,
        outputTokens: null,
        succeeded: false,
        errorCode: "api_500",
      },
    ]);
  });

  it("refuses once the monthly limit is used, without calling the service", async () => {
    const { d, logged } = deps(
      {},
      { enabled: true, monthlyLimit: 3, callsThisMonth: 3 },
    );
    const r = await runAutofill(d, png);
    expect(r).toMatchObject({
      ok: false,
      error: { message: AUTOFILL_LIMIT_MESSAGE },
    });
    expect(d.extract).not.toHaveBeenCalled();
    expect(logged).toEqual([]);
  });

  it("falls back to the environment limit when Settings has none", async () => {
    const { d } = deps(
      { envLimit: 2 },
      { enabled: true, monthlyLimit: null, callsThisMonth: 2 },
    );
    expect((await runAutofill(d, png)).ok).toBe(false);
  });

  it("refuses when the switch is off or there is no key", async () => {
    const off = deps(
      {},
      { enabled: false, monthlyLimit: 3, callsThisMonth: 0 },
    );
    expect(await runAutofill(off.d, png)).toMatchObject({
      ok: false,
      error: { message: AUTOFILL_UNAVAILABLE },
    });
    const noKey = deps({ hasApiKey: false });
    expect((await runAutofill(noKey.d, png)).ok).toBe(false);
    expect(off.d.extract).not.toHaveBeenCalled();
    expect(noKey.d.extract).not.toHaveBeenCalled();
  });

  it("rejects other file types and oversized files before any call", async () => {
    const { d } = deps();
    expect((await runAutofill(d, { ...png, mediaType: "text/html" })).ok).toBe(
      false,
    );
    expect((await runAutofill(d, { ...png, size: 11 * 1024 * 1024 })).ok).toBe(
      false,
    );
    expect(d.extract).not.toHaveBeenCalled();
  });
});

describe("extractCommunication", () => {
  function client(response: unknown, reject = false) {
    const create = vi.fn(async (_params: unknown) => {
      if (reject) throw new Error("network");
      return response;
    });
    return {
      client: { messages: { create } } as unknown as AutofillClient,
      create,
    };
  }

  it("sends a PDF as a document with the structured-output schema and parses the reply", async () => {
    const { client: c, create } = client({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(SAMPLE_EMAIL) }],
      usage: { input_tokens: 900, output_tokens: 120 },
    });
    const r = await extractCommunication(
      c,
      { mediaType: "application/pdf", base64: "JVBER" },
      "2026-09-20",
    );
    expect(r).toEqual({
      extraction: SAMPLE_EMAIL,
      inputTokens: 900,
      outputTokens: 120,
    });
    const params = create.mock.calls[0][0] as {
      model: string;
      output_config: { format: { type: string } };
      messages: { content: { type: string }[] }[];
    };
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.messages[0].content[0].type).toBe("document");
  });

  it("raises a typed error, keeping token counts, for unusable output", async () => {
    const { client: c } = client({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "not json" }],
      usage: { input_tokens: 5, output_tokens: 2 },
    });
    await expect(
      extractCommunication(
        c,
        { mediaType: "image/png", base64: "x" },
        "2026-09-20",
      ),
    ).rejects.toMatchObject({
      code: "bad_output",
      inputTokens: 5,
      outputTokens: 2,
    });
  });

  it("raises a typed error when the service call itself fails", async () => {
    const { client: c } = client(null, true);
    await expect(
      extractCommunication(
        c,
        { mediaType: "image/png", base64: "x" },
        "2026-09-20",
      ),
    ).rejects.toBeInstanceOf(ExtractionError);
  });
});
