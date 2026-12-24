import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

// A database that answers every request with a server error (task 16.10).
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () =>
    createClient("http://localhost:1", "key", {
      auth: { persistSession: false },
      global: {
        fetch: async () =>
          new Response(JSON.stringify({ message: "boom", code: "XX000" }), {
            status: 500,
          }),
      },
    }),
}));

import { listContacts, getContactPage } from "./directory";
import { parseDirectoryFilters } from "@/lib/directory-filters";
import { getMemberDirectory } from "./members";
import { getMyNotifications } from "./notifications";
import { listCommittees } from "./people";
import { getLogoSrc } from "./settings";

describe("a failed read", () => {
  it.each([
    ["a filtered list", () => listContacts(parseDirectoryFilters({ q: "a" }))],
    ["a record", () => getContactPage("CON-0001")],
    ["a picker's members", () => getMemberDirectory()],
    ["the committees", () => listCommittees()],
  ])("throws rather than looking empty: %s", async (_name, read) => {
    await expect(read()).rejects.toThrow("boom");
  });

  it("does not take the page down for the bell or the logo", async () => {
    expect(await getMyNotifications()).toEqual({ unread: 0, items: [] });
    expect(await getLogoSrc()).toBeNull();
  });
});
