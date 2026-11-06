"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import {
  ArrowRightIcon,
  BackpackIcon,
  CardStackIcon,
  ChatBubbleIcon,
  CheckCircledIcon,
  ClockIcon,
  FileTextIcon,
  IdCardIcon,
  MagnifyingGlassIcon,
  PersonIcon,
  TargetIcon,
} from "@radix-ui/react-icons";
import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { QUICK_ACTION_ICONS } from "@/components/quick-actions/quick-actions";
import { Button } from "@/components/ui/button";
import { CommitteeIcon } from "@/components/ui/icons";
import { Kbd } from "@/components/ui/kbd";
import { RecordRef } from "@/components/ui/record-ref";
import { StatusBadge } from "@/components/ui/status-badge";
import { useRestoreFocus } from "@/components/ui/use-restore-focus";
import { cx } from "@/lib/cx";
import type { QuickActionKey } from "@/lib/quick-actions";
import { recordFromPath } from "@/lib/quick-actions";
import {
  buildGroups,
  flattenGroups,
  MIN_QUERY_LENGTH,
  PALETTE_GROUP_LIMIT,
  pushRecent,
  readRecents,
  searchResponseSchema,
  type GotoTab,
  type PaletteItem,
  type SearchResult,
  type SearchType,
} from "@/lib/search";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: "true";
}>;

const TYPE_ICONS: Record<SearchType, IconComponent> = {
  initiative: TargetIcon,
  communication: ChatBubbleIcon,
  decision: CheckCircledIcon,
  department: BackpackIcon,
  contact: IdCardIcon,
  member: PersonIcon,
  committee: CommitteeIcon,
  document: FileTextIcon,
  finance_request: CardStackIcon,
  minutes: FileTextIcon,
};

/** Wait this long after the last keystroke before asking the database. */
const DEBOUNCE_MS = 60;

/**
 * The command palette (task 4.2), opened with ⌘K or Ctrl+K from every page. A Radix dialog
 * around an ARIA combobox: the input keeps focus, arrows move the active option, Enter
 * chooses, Esc closes. Results are what `public.search` returns for the signed-in member;
 * empty text shows recent items and actions. Also records record pages as recent items.
 */
export function CommandPalette({
  open,
  onOpenChange,
  memberId,
  tabs,
  actions,
  onAction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  memberId: string;
  /** Tabs this member may open, for "Go to". */
  tabs: readonly GotoTab[];
  /** +New actions this member's tier may use. */
  actions: readonly QuickActionKey[];
  /** Runs an action (opens its sheet) once the palette has closed. */
  onAction: (key: QuickActionKey) => void;
}) {
  const pathname = usePathname();
  const restoreFocus = useRestoreFocus(open);
  const handingOver = useRef(false);

  // Remember record pages as recent items, titled by the page's own heading.
  useEffect(() => {
    const record = recordFromPath(pathname);
    if (!record) return;
    const timer = window.setTimeout(() => {
      const title = document
        .querySelector("main h1")
        ?.textContent?.replace(/\s+/g, " ")
        .trim();
      if (title)
        pushRecent(memberId, { url: pathname, title, ref: record.ref });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [pathname, memberId]);

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 animate-fade-in bg-scrim" />
        <RadixDialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            if (handingOver.current) {
              handingOver.current = false;
              event.preventDefault();
              return;
            }
            restoreFocus(event);
          }}
          className="fixed top-[max(1rem,8dvh)] left-1/2 z-50 flex max-h-[min(34rem,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 animate-fade-in flex-col overflow-hidden rounded-sheet border border-line bg-surface-raised shadow-popover"
        >
          <RadixDialog.Title className="sr-only">Search</RadixDialog.Title>
          <PaletteBody
            memberId={memberId}
            tabs={tabs}
            actions={actions}
            onClose={() => onOpenChange(false)}
            onAction={(key) => {
              handingOver.current = true;
              onOpenChange(false);
              onAction(key);
            }}
          />
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

const NO_RESULTS: SearchResult[] = [];

type Loaded = { query: string; results: SearchResult[]; failed: boolean };

/** Everything inside the dialog. Mounted per opening, so each starts empty. */
function PaletteBody({
  memberId,
  tabs,
  actions,
  onClose,
  onAction,
}: {
  memberId: string;
  tabs: readonly GotoTab[];
  actions: readonly QuickActionKey[];
  onClose: () => void;
  onAction: (key: QuickActionKey) => void;
}) {
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [recents] = useState(() => readRecents(memberId));

  const text = query.trim();
  const searching = text.length >= MIN_QUERY_LENGTH;

  // Ask the database shortly after typing stops; a newer keystroke cancels the request.
  useEffect(() => {
    if (!searching) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search?q=${encodeURIComponent(text)}&limit=${PALETTE_GROUP_LIMIT}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("search failed");
        const body = searchResponseSchema.parse(await response.json());
        setLoaded({ query: text, results: body.results, failed: false });
      } catch {
        if (controller.signal.aborted) return;
        setLoaded({ query: text, results: [], failed: true });
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [text, searching]);

  // Results of an earlier text stay on screen until the new ones arrive; the list says
  // which text it answers, so a fast Enter never opens a stale result.
  const results = searching ? (loaded?.results ?? NO_RESULTS) : NO_RESULTS;
  const settled = !searching || loaded?.query === text;
  const failed = searching && settled && loaded?.failed === true;

  const groups = useMemo(
    () =>
      buildGroups({
        query: text,
        results,
        recents,
        offeredActions: actions,
        tabs,
      }),
    [text, results, recents, actions, tabs],
  );
  const items = useMemo(() => flattenGroups(groups), [groups]);
  const foundIndex = items.findIndex((item) => item.id === activeId);
  const activeIndex = items.length === 0 ? -1 : Math.max(foundIndex, 0);
  const indexOf = useMemo(
    () => new Map(items.map((item, i) => [item.id, i])),
    [items],
  );
  const optionId = (index: number) => `${listId}-option-${index}`;

  useEffect(() => {
    if (activeIndex < 0) return;
    document
      .getElementById(`${listId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId]);

  const choose = useCallback(
    (item: PaletteItem) => {
      switch (item.kind) {
        case "result":
          pushRecent(memberId, {
            url: item.result.url,
            title: item.result.title,
            ref: item.result.ref,
          });
          router.push(item.result.url);
          onClose();
          return;
        case "recent":
          router.push(item.recent.url);
          onClose();
          return;
        case "goto":
          router.push(item.href);
          onClose();
          return;
        case "action":
          onAction(item.action.key);
          return;
      }
    },
    [memberId, router, onClose, onAction],
  );

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (items.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (activeIndex + step + items.length) % items.length;
      setActiveId(items[next].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = items[activeIndex];
      if (item && settled) choose(item);
    }
  }

  const empty = searching && settled && !failed && items.length === 0;
  const status = !searching
    ? ""
    : !settled
      ? "Searching"
      : failed
        ? "Search is unavailable right now"
        : `${results.length} ${results.length === 1 ? "result" : "results"}`;

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="shrink-0 text-ink-muted"
        />
        <input
          role="combobox"
          aria-label="Search"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            activeIndex >= 0 ? optionId(activeIndex) : undefined
          }
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          placeholder="Search initiatives, people, departments, IDs"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveId(null);
          }}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-subtle focus-visible:-outline-offset-2"
        />
        <Kbd>Esc</Kbd>
        <span className="md:hidden">
          <Button variant="quiet" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </span>
      </div>

      <div
        id={listId}
        role="listbox"
        aria-label="Search results"
        aria-busy={!settled}
        data-results-for={searching && settled ? text : undefined}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-2"
      >
        {groups.map((group) => {
          const labelId = `${listId}-group-${group.id}`;
          return (
            <div
              key={group.id}
              role="group"
              aria-labelledby={labelId}
              className="mb-1 last:mb-0"
            >
              <div
                id={labelId}
                className="px-2 pt-2 pb-1 text-caption font-semibold text-ink-muted"
              >
                {group.label}
              </div>
              {group.items.map((item) => {
                const index = indexOf.get(item.id) ?? 0;
                return (
                  <Option
                    key={item.id}
                    id={optionId(index)}
                    item={item}
                    active={index === activeIndex}
                    onHover={() => setActiveId(item.id)}
                    onChoose={() => choose(item)}
                  />
                );
              })}
            </div>
          );
        })}
        {!searching && groups.length === 0 && (
          <p className="px-2 py-6 text-table text-ink-muted">
            Type at least {MIN_QUERY_LENGTH} characters to search, or an ID like
            INI-0042 to jump to a record.
          </p>
        )}
        {empty && (
          <p className="px-2 py-6 text-table text-ink-muted">
            Nothing matches &ldquo;{text}&rdquo;. Try a name, a topic, or an ID
            like INI-0042.
          </p>
        )}
        {failed && (
          <p role="alert" className="px-2 py-6 text-table text-ink-danger">
            Search didn&rsquo;t answer. Try again in a moment.
          </p>
        )}
      </div>

      <p role="status" className="sr-only">
        {status}
      </p>
      <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2 text-caption text-ink-muted md:flex">
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Kbd>↵</Kbd> to open
        </span>
        {searching && !settled && <span className="ml-auto">Searching</span>}
      </div>
    </>
  );
}

function Option({
  id,
  item,
  active,
  onHover,
  onChoose,
}: {
  id: string;
  item: PaletteItem;
  active: boolean;
  onHover: () => void;
  onChoose: () => void;
}) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={onChoose}
      className={cx(
        "flex min-w-0 cursor-pointer items-center gap-3 rounded-control px-2 py-2",
        active ? "bg-surface-selected" : "hover:bg-surface-hover",
      )}
    >
      <OptionBody item={item} />
    </div>
  );
}

function OptionBody({ item }: { item: PaletteItem }) {
  const icon = "mt-0.5 size-[15px] shrink-0 text-ink-muted";
  switch (item.kind) {
    case "result": {
      const { result } = item;
      const Icon = TYPE_ICONS[result.type];
      return (
        <>
          <Icon aria-hidden="true" className={icon} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex min-w-0 items-baseline gap-2">
              {result.ref && <RecordRef id={result.ref} className="shrink-0" />}
              <span className="min-w-0 truncate text-table font-semibold text-ink">
                {result.title}
              </span>
            </span>
            <span className="flex min-w-0 items-center gap-2 text-caption text-ink-muted">
              {result.statusKind && (
                <StatusBadge
                  kind={result.statusKind}
                  label={result.statusLabel ?? undefined}
                  size="sm"
                  bare
                />
              )}
              {result.subtitle && (
                <span className="min-w-0 truncate">{result.subtitle}</span>
              )}
            </span>
          </span>
          {result.exact && (
            <ArrowRightIcon
              aria-hidden="true"
              className="shrink-0 text-ink-muted"
            />
          )}
        </>
      );
    }
    case "recent":
      return (
        <>
          <ClockIcon aria-hidden="true" className={icon} />
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            {item.recent.ref && (
              <RecordRef id={item.recent.ref} className="shrink-0" />
            )}
            <span className="min-w-0 truncate text-table font-semibold text-ink">
              {item.recent.title}
            </span>
          </span>
        </>
      );
    case "action": {
      const Icon = QUICK_ACTION_ICONS[item.action.key];
      return (
        <>
          <Icon aria-hidden="true" className={icon} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-table font-semibold text-ink">
              {item.action.label}
            </span>
            <span className="truncate text-caption text-ink-muted">
              {item.action.hint}
            </span>
          </span>
          <Kbd>N {item.action.letter}</Kbd>
        </>
      );
    }
    case "goto":
      return (
        <>
          <ArrowRightIcon aria-hidden="true" className={icon} />
          <span className="min-w-0 flex-1 truncate text-table font-semibold text-ink">
            {item.label}
          </span>
        </>
      );
  }
}
