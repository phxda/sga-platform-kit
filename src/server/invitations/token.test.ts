// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateToken, hashToken, inviteUrl } from "./token";

describe("invitation tokens", () => {
  it("generates a 32-byte url-safe token that differs each time", () => {
    const a = generateToken();
    const b = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it("hashes to a SHA-256 hex digest the database accepts", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hashToken(generateToken())).toMatch(/^[0-9a-f]{64}$/);
  });

  it("builds the link under APP_URL", () => {
    expect(inviteUrl("http://localhost:3000/", "tok")).toBe(
      "http://localhost:3000/invite/tok",
    );
  });
});
