import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./gallery", () => ({ Gallery: () => "gallery" }));

import { devToolsAllowed } from "@/lib/dev-tools";
import ComponentsPage from "./page";

afterEach(() => vi.unstubAllEnvs());

// The guard is an async server component inside Suspense; call it the way React does.
async function renderGuard() {
  const element = ComponentsPage();
  const suspense = element.props.children;
  return await (suspense.type as () => Promise<unknown>)();
}

describe("/dev/components", () => {
  it.each(["preview", "production", "", "LOCAL"])(
    "answers 404 when APP_ENV is %j",
    async (value) => {
      vi.stubEnv("APP_ENV", value);
      await expect(renderGuard()).rejects.toThrow("NEXT_NOT_FOUND");
    },
  );

  it("answers 404 when APP_ENV is unset", async () => {
    vi.stubEnv("APP_ENV", undefined);
    await expect(renderGuard()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("renders when APP_ENV is local", async () => {
    vi.stubEnv("APP_ENV", "local");
    await expect(renderGuard()).resolves.toBeDefined();
    expect(render(<ComponentsPage />)).toBeTruthy();
  });

  it("is allowed only for the exact value local", () => {
    expect(devToolsAllowed({ APP_ENV: "local" })).toBe(true);
    expect(devToolsAllowed({ APP_ENV: "preview" })).toBe(false);
    expect(devToolsAllowed({})).toBe(false);
  });
});
