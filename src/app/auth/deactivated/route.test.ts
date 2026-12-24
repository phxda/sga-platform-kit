// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const { rpc, signOut, getClaims } = vi.hoisted(() => ({
  rpc: vi.fn(),
  signOut: vi.fn(),
  getClaims: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc, auth: { signOut, getClaims } }),
}));
import { GET } from "./route";

const visit = async () =>
  (await GET(new NextRequest("https://sga.test/auth/deactivated"))).headers.get(
    "location",
  );

beforeEach(() => {
  vi.clearAllMocks();
  getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } } });
});

it("signs out someone who is no longer an active member", async () => {
  rpc.mockResolvedValue({ data: { member_id: null }, error: null });
  expect(await visit()).toBe("https://sga.test/sign-in?error=deactivated");
  expect(signOut).toHaveBeenCalled();
});

it("keeps an active member signed in", async () => {
  rpc.mockResolvedValue({ data: { member_id: "m1" }, error: null });
  expect(await visit()).toBe("https://sga.test/");
  expect(signOut).not.toHaveBeenCalled();
});

it("keeps the session when the database fails", async () => {
  rpc.mockResolvedValue({
    data: null,
    error: { code: "57P03", message: "down" },
  });
  await expect(visit()).rejects.toThrow("down");
  expect(signOut).not.toHaveBeenCalled();
});

it("sends a signed-out visitor to sign-in", async () => {
  getClaims.mockResolvedValue({ data: null });
  expect(await visit()).toBe("https://sga.test/sign-in");
});
