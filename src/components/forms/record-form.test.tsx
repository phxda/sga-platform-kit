import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fail, ok } from "@/lib/action-result";
import { TextField } from "@/components/ui/field";
import { ToastProvider } from "@/components/ui/toast";
import { RecordForm } from "./record-form";

const schema = z.object({
  title: z.string().trim().min(1, "Give it a title"),
  note: z.string(),
});

function Harness({
  onSave,
  onUndo,
}: {
  onSave: (v: z.output<typeof schema>) => ReturnType<typeof okOrFail>;
  onUndo?: () => ReturnType<typeof okOrFail>;
}) {
  return (
    <ToastProvider>
      <RecordForm
        formId="test"
        recordId="INI-0001"
        schema={schema}
        defaultValues={{ title: "", note: "" }}
        onSave={onSave}
        onUndo={onUndo}
        savedMessage="Saved it"
        draftDelay={10}
      >
        {(form) => (
          <>
            <TextField label="Title" {...form.field("title")} />
            <TextField label="Note" {...form.field("note")} />
          </>
        )}
      </RecordForm>
    </ToastProvider>
  );
}
const okOrFail = async () =>
  ok({ id: "1" }) as
    ReturnType<typeof ok<{ id: string }>> | ReturnType<typeof fail>;

describe("RecordForm", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(cleanup);

  it("restores a half-filled draft after the form is closed and reopened", async () => {
    const first = render(<Harness onSave={okOrFail} />);
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Half done" },
    });
    await waitFor(() => expect(screen.getByText("Draft saved")).toBeTruthy());
    first.unmount();

    render(<Harness onSave={okOrFail} />);
    await waitFor(() =>
      expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
        "Half done",
      ),
    );
    expect(screen.getByText(/Restored your unsaved draft/)).toBeTruthy();
  });

  it("shows inline validation from the schema", async () => {
    const onSave = vi.fn(okOrFail);
    render(<Harness onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    expect(await screen.findAllByText("Give it a title")).not.toHaveLength(0);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("focuses the first invalid field and counts them when several fail", async () => {
    render(
      <ToastProvider>
        <RecordForm
          formId="two"
          schema={z.object({
            ok: z.string(),
            title: z.string().min(1, "Give it a title"),
            place: z.string().min(1, "Say where"),
          })}
          defaultValues={{ ok: "", title: "", place: "" }}
          onSave={okOrFail}
          savedMessage="Saved"
        >
          {(form) => (
            <>
              <TextField label="Fine" {...form.field("ok")} />
              <TextField label="Title" {...form.field("title")} />
              <TextField label="Place" {...form.field("place")} />
            </>
          )}
        </RecordForm>
      </ToastProvider>,
    );
    const submit = screen.getByRole("button", { name: /Save/ });
    fireEvent.click(submit);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "2 fields need attention.",
    );
    expect(document.activeElement).toBe(screen.getByLabelText("Title"));
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Now set" },
    });
    fireEvent.click(submit);
    expect((await screen.findByRole("alert")).textContent).toBe("Say where");
    expect(document.activeElement).toBe(screen.getByLabelText("Place"));
  });

  it("keeps the input and shows the error when a save fails", async () => {
    const onSave = vi.fn(async () =>
      fail("forbidden", "You don't have permission to do that."),
    );
    render(<Harness onSave={onSave} />);
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Keep me" },
    });
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText("Title"), {
        key: "Enter",
        metaKey: true,
      });
    });
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "You don't have permission to do that.",
    );
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
      "Keep me",
    );
    expect(window.localStorage.getItem("sga:draft:test:INI-0001")).toBeTruthy();
  });

  it("clears the draft and offers Undo after a successful save", async () => {
    const onUndo = vi.fn(okOrFail);
    render(<Harness onSave={okOrFail} onUndo={onUndo} />);
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Done" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save/ }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    expect(window.localStorage.getItem("sga:draft:test:INI-0001")).toBeNull();
    fireEvent.click(undo);
    await waitFor(() => expect(onUndo).toHaveBeenCalled());
  });
});
