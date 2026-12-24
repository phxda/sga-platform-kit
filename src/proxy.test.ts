// @vitest-environment node
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const KID = "test-key";
const { publicKey, privateKey } = generateKeyPairSync("ec", {
  namedCurve: "P-256",
});
const forged = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
const now = () => Math.floor(Date.now() / 1000);
const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

function token(key: KeyObject, exp: number, kid: string) {
  const body = `${b64({ alg: "ES256", typ: "JWT", kid })}.${b64({ sub: "u1", exp })}`;
  const signature = sign("sha256", Buffer.from(body), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `${body}.${signature.toString("base64url")}`;
}

function session(key: KeyObject, exp: number, kid = KID) {
  return {
    access_token: token(key, exp, kid),
    refresh_token: "refresh",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: { id: "u1" },
  };
}

const visit = (path: string, value?: object) =>
  proxy(
    new NextRequest(`https://sga.test${path}`, {
      headers: value
        ? { cookie: `sb-proj-auth-token=base64-${b64(value)}` }
        : {},
    }),
  );

const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proj.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push(new URL(url).pathname);
    if (url.includes("jwks.json"))
      return Response.json({
        keys: [
          {
            ...publicKey.export({ format: "jwk" }),
            kid: KID,
            alg: "ES256",
            key_ops: ["verify"],
          },
        ],
      });
    if (url.includes("/token"))
      return Response.json(session(privateKey, now() + 3600));
    throw new Error(`unexpected request: ${url}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("makes no network call for a valid session once the public key is cached", async () => {
  const valid = session(privateKey, now() + 3600);
  await visit("/initiatives", valid);
  calls.length = 0;
  const response = await visit("/initiatives", valid);
  expect(response.headers.get("location")).toBeNull();
  expect(calls).toEqual([]);
});

it("sends a bad signature to sign-in without asking the Auth server", async () => {
  const response = await visit("/", session(forged, now() + 3600));
  expect(response.headers.get("location")).toBe("https://sga.test/sign-in");
  expect(calls.filter((path) => !path.includes("jwks"))).toEqual([]);
});

it("refreshes an expired session and stores the new cookie", async () => {
  const response = await visit("/", session(privateKey, now() - 60));
  expect(response.headers.get("location")).toBeNull();
  expect(calls).toContain("/auth/v1/token");
  expect(response.headers.get("set-cookie")).toContain("sb-proj-auth-token");
});

it("sends signed-out visitors to sign-in, except on public paths", async () => {
  expect((await visit("/")).headers.get("location")).toContain("/sign-in");
  expect((await visit("/sign-in")).headers.get("location")).toBeNull();
});

it("answers 503, not a sign-out, when the Auth service can't be reached", async () => {
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed");
  });
  const response = await visit(
    "/",
    session(privateKey, now() + 3600, "key-not-cached"),
  );
  expect(response.status).toBe(503);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("set-cookie")).toBeNull();
});
