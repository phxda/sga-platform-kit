// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

// The pgTAP test embeds a copy of the bootstrap script (the Supabase CLI mounts only
// supabase/tests into its container). This keeps the copy and the real script identical.
describe("first-leader bootstrap script", () => {
  it("is the same function the pgTAP test exercises", () => {
    const script = read("supabase/bootstrap/first-leader.sql");
    const fn = script.slice(
      script.indexOf("create function pg_temp.bootstrap_first_leader"),
    );
    const test = read("supabase/tests/21-bootstrap.test.sql");
    const copy = test.slice(
      test.indexOf("create function pg_temp.bootstrap_first_leader"),
      test.indexOf("-- END COPY"),
    );
    expect(copy.trim()).toBe(fn.trim());
  });
});
