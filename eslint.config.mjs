import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  // The service-role client bypasses RLS: only the reminder job and invitation code may use it
  // (ARCHITECTURE.md 6.1).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/supabase/admin", "@/lib/supabase/admin"],
              message:
                "The service-role client is only for src/server/jobs/** and src/server/invitations/**.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/jobs/**", "src/server/invitations/**"],
    rules: { "no-restricted-imports": "off" },
  },
]);

export default eslintConfig;
