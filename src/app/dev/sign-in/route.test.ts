// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const startSessionForEmail = vi.fn(async () => true);
const rpc = vi.fn(async () => ({ data: "ok" }));
const createClient = vi.fn(async () => ({ rpc }));

vi.mock("@/server/invitations/session", () => ({ startSessionForEmail }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

const { GET } = await import("./route");

const request = (query = "email=chair@demo.sga.test") =>
  new NextRequest(`http://localhost:3000/dev/sign-in?${query}`);

describe("/dev/sign-in", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it.each(["production", "preview", "", "LOCAL", "locale"])(
    "answers 404 and touches nothing when APP_ENV is %j",
    async (appEnv) => {
      vi.stubEnv("APP_ENV", appEnv);
      const response = await GET(request());
      expect(response.status).toBe(404);
      expect(startSessionForEmail).not.toHaveBeenCalled();
      expect(createClient).not.toHaveBeenCalled();
    },
  );

  it("answers 404 when APP_ENV is not set at all", async () => {
    vi.stubEnv("APP_ENV", undefined as unknown as string);
    delete process.env.APP_ENV;
    const response = await GET(request());
    expect(response.status).toBe(404);
    expect(startSessionForEmail).not.toHaveBeenCalled();
  });

  it("signs in a demo user when APP_ENV is local", async () => {
    vi.stubEnv("APP_ENV", "local");
    const response = await GET(
      request("email=chair@demo.sga.test&next=/account"),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/account",
    );
    expect(startSessionForEmail).toHaveBeenCalledWith("chair@demo.sga.test");
  });

  it("refuses real members even when local", async () => {
    vi.stubEnv("APP_ENV", "local");
    const response = await GET(request("email=president@jhu.edu"));
    expect(response.status).toBe(403);
    expect(startSessionForEmail).not.toHaveBeenCalled();
  });

  it("refuses demo emails that are not active members", async () => {
    vi.stubEnv("APP_ENV", "local");
    rpc.mockResolvedValueOnce({ data: "deactivated" });
    const response = await GET(request());
    expect(response.status).toBe(403);
    expect(startSessionForEmail).not.toHaveBeenCalled();
  });

  it("only redirects to same-origin paths", async () => {
    vi.stubEnv("APP_ENV", "local");
    const response = await GET(
      request("email=a@demo.sga.test&next=//evil.example"),
    );
    expect(response.headers.get("location")).toBe(
      "http://localhost:3000/account",
    );
  });
});
