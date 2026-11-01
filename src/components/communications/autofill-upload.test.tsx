import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { autofillCommunication } from "@/server/actions/autofill";
import { AutofillUpload } from "./autofill-upload";

vi.mock("@/server/actions/autofill", () => ({
  autofillCommunication: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

const file = () => new File(["x"], "email.png", { type: "image/png" });

describe("AutofillUpload", () => {
  it("passes the suggestion to the form and asks the person to check it", async () => {
    vi.mocked(autofillCommunication).mockResolvedValue({
      ok: true,
      data: {
        contactId: "c1",
        contactHint: "Dev Holm",
        channelId: "e",
        subject: "S",
        summary: "T",
        occurredOn: "2026-09-17",
        occurredTime: "",
      },
    });
    const onSuggestion = vi.fn();
    render(<AutofillUpload onSuggestion={onSuggestion} />);
    fireEvent.change(screen.getByTestId("autofill-file"), {
      target: { files: [file()] },
    });
    await waitFor(() => expect(onSuggestion).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toMatch(
      /check every field/i,
    );
  });

  it("on failure shows the message and leaves the form alone", async () => {
    vi.mocked(autofillCommunication).mockResolvedValue({
      ok: false,
      error: { code: "unknown", message: "Autofill couldn't read that file." },
    });
    const onSuggestion = vi.fn();
    render(<AutofillUpload onSuggestion={onSuggestion} />);
    fireEvent.change(screen.getByTestId("autofill-file"), {
      target: { files: [file()] },
    });
    await screen.findByRole("alert");
    expect(onSuggestion).not.toHaveBeenCalled();
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("recovers when the action throws", async () => {
    vi.mocked(autofillCommunication).mockRejectedValue(new Error("boom"));
    const onSuggestion = vi.fn();
    render(<AutofillUpload onSuggestion={onSuggestion} />);
    fireEvent.change(screen.getByTestId("autofill-file"), {
      target: { files: [file()] },
    });
    await screen.findByRole("alert");
    expect(onSuggestion).not.toHaveBeenCalled();
  });
});
