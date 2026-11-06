import type { MinutesClient } from "./extract";

// A stand-in for the AI service, used only by the end-to-end tests (task 12.2): the tests
// must never call the real service, and the page they drive runs in a real server. It is on
// only when the server is started with MINUTES_FAKE_EXTRACTION=1 in a local environment
// (APP_ENV=local); everywhere else it does nothing and the real client is used.
//
// It reads the minutes' text for lines of the form
//   TASK: title | owner | YYYY-MM-DD | description
//   INITIATIVE: title | owner | YYYY-MM-DD | description
// and answers in the same shape the real service does (a JSON text block and token usage),
// so everything after the service boundary runs for real.

export function fakeExtractionEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return env.APP_ENV === "local" && env.MINUTES_FAKE_EXTRACTION === "1";
}

type Block = { type?: string; text?: string };

export function fakeItemsFrom(text: string) {
  const items: Record<string, string>[] = [];
  for (const line of text.split("\n")) {
    const match = /^\s*(TASK|INITIATIVE):\s*(.+)$/i.exec(line);
    if (!match) continue;
    const [title = "", owner = "", dueDate = "", description = ""] = match[2]!
      .split("|")
      .map((part) => part.trim());
    items.push({
      kind: match[1]!.toLowerCase(),
      title,
      description,
      ownerName: owner,
      dueDate,
      committee: "",
      sourceExcerpt: line.trim().slice(0, 300),
    });
  }
  return items;
}

export function createFakeMinutesClient(): MinutesClient {
  return {
    messages: {
      create: async (params: { messages: { content: string | Block[] }[] }) => {
        const content = params.messages[0]?.content ?? [];
        const text =
          typeof content === "string"
            ? content
            : content.map((b) => b.text ?? "").join("\n");
        return {
          stop_reason: "end_turn",
          content: [
            {
              type: "text",
              text: JSON.stringify({ items: fakeItemsFrom(text) }),
            },
          ],
          usage: { input_tokens: 100, output_tokens: 50 },
        };
      },
    },
  } as unknown as MinutesClient;
}
