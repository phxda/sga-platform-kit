import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/ui/toast";
import type { DocumentItem } from "@/server/queries/documents";

const actions = vi.hoisted(() => ({
  linkRecords: vi.fn(async (): Promise<unknown> => ({ ok: true })),
  unlinkRecords: vi.fn(async () => ({ ok: true })),
  setDocumentArchived: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/server/actions/links", () => actions);
vi.mock("@/server/actions/documents", () => actions);
vi.mock("./attach-document", () => ({ AttachDocument: () => null }));
import { DocumentsPanel } from "./documents-panel";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const item: DocumentItem = {
  id: "doc",
  linkId: "link",
  title: "Agenda",
  kind: "link",
  url: "https://example.edu",
  mimeType: null,
  sizeBytes: null,
  createdAt: "2026-12-01T12:00:00Z",
  uploadedById: "me",
  uploadedByName: "Me",
  fileUrl: null,
  preview: null,
};
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const show = () =>
  render(
    <ToastProvider>
      <DocumentsPanel
        self={{ type: "contact", id: "c1" }}
        items={[item]}
        canAttach
        canEditAny={false}
        memberId="me"
        maxUploadMb={10}
      />
    </ToastProvider>,
  );

it("offers Undo after removing a document, which attaches it again", async () => {
  show();
  await press("Remove Agenda from this record");
  expect(actions.unlinkRecords).toHaveBeenCalledWith({ linkId: "link" });
  expect(screen.getByText("Agenda removed from this record")).toBeTruthy();
  await press("Undo");
  expect(actions.linkRecords).toHaveBeenCalledWith({
    from: { type: "contact", id: "c1" },
    to: { type: "document", id: "doc" },
  });
});

it("offers Undo after archiving, and says when the undo fails", async () => {
  show();
  await press("Archive Agenda");
  expect(screen.getByText("Agenda archived")).toBeTruthy();
  actions.setDocumentArchived.mockResolvedValueOnce({
    ok: false,
    error: { message: "Not allowed" },
  } as never);
  await press("Undo");
  expect(actions.setDocumentArchived).toHaveBeenLastCalledWith({
    id: "doc",
    archived: false,
  });
  expect(screen.getByText("Couldn't undo")).toBeTruthy();
});
