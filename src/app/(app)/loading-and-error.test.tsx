import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ErrorPage from "./error";

afterEach(cleanup);

it("no page shows a blank area while it loads", () => {
  const root = join(process.cwd(), "src/app/(app)");
  const blank = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /(page|layout)\.tsx$/.test(file) && file !== "layout.tsx")
    .filter((file) =>
      /fallback=\{(null|<PageLoading \/>)\}/.test(
        readFileSync(join(root, file), "utf8"),
      ),
    );
  expect(blank).toEqual([]);
});

it("the error screen announces itself and loads the page again", () => {
  const retry = vi.fn();
  render(<ErrorPage retry={retry} />);
  expect(screen.getByRole("alert").textContent).toContain("couldn't load");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});
