"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useTransition } from "react";

/**
 * The page's URL as editable state. `query` is the search string the server rendered with
 * (passed down, so no component needs useSearchParams); `apply` edits a copy and replaces
 * the URL, which re-renders the page on the server. Edits made before the page catches up
 * build on each other instead of overwriting.
 */
export function useUrlState(query: string) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const latest = useRef(query);
  useEffect(() => {
    latest.current = query;
  }, [query]);

  const apply = useCallback(
    (edit: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(latest.current);
      edit(params);
      const next = params.toString();
      latest.current = next;
      start(() => {
        router.replace(next ? `${pathname}?${next}` : pathname, {
          scroll: false,
        });
      });
    },
    [pathname, router],
  );

  return { apply, pending };
}
