"use client";

import {
  ChatBubbleIcon,
  CheckCircledIcon,
  ClockIcon,
  EnvelopeClosedIcon,
  FilePlusIcon,
  FileTextIcon,
  Pencil2Icon,
  PersonIcon,
  TargetIcon,
} from "@radix-ui/react-icons";
import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { Kbd } from "@/components/ui/kbd";
import { Sheet } from "@/components/ui/sheet";
import {
  QUICK_ACTIONS,
  quickActionForLetter,
  recordFromPath,
  type QuickActionKey,
} from "@/lib/quick-actions";

const loadActionSheet = () => import("./action-sheet");

/** The nine forms behind +New are most of the shell's JavaScript: fetched on first use. */
export const ActionSheet = dynamic(
  () => loadActionSheet().then((m) => m.ActionSheet),
  { ssr: false },
);

export const QUICK_ACTION_ICONS: Record<
  QuickActionKey,
  ComponentType<{ className?: string; "aria-hidden"?: "true" }>
> = {
  initiative: TargetIcon,
  communication: EnvelopeClosedIcon,
  contact: PersonIcon,
  decision: CheckCircledIcon,
  update: Pencil2Icon,
  "follow-up": ClockIcon,
  meeting: ChatBubbleIcon,
  document: FilePlusIcon,
  minutes: FileTextIcon,
};

/** The spec's four "+New" records come first; the rest of its common tasks follow a rule. */
const FIRST_GROUP = 4;

function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
  );
}

/**
 * +New (task 4.1): the menu of quick actions and the sheet each one opens over the current
 * page, pre-linked to the record on screen. `N` opens the menu (the shell binds it); a
 * letter then opens an action. Only `actions` (what the member's tier may use) are offered.
 */
export function QuickActions({
  actions,
  open,
  onOpenChange,
  pathname,
  launch,
}: {
  actions: readonly QuickActionKey[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
  /** Opens one action's sheet directly (the command palette); `session` makes each request new. */
  launch?: { key: QuickActionKey; session: number } | null;
}) {
  const [active, setActive] = useState<{
    key: QuickActionKey;
    open: boolean;
    session: number;
  } | null>(null);
  // Set while the menu hands over to an action's sheet, so closing the menu leaves focus alone.
  const handingOver = useRef(false);
  const onScreen = recordFromPath(pathname);
  const offered = QUICK_ACTIONS.filter((a) => actions.includes(a.key));

  const choose = useCallback(
    (key: QuickActionKey) => {
      handingOver.current = true;
      onOpenChange(false);
      setActive((current) => ({
        key,
        open: true,
        session: (current?.session ?? 0) + 1,
      }));
    },
    [onOpenChange],
  );

  // The command palette asks for an action by name: open its sheet, skipping the menu.
  const launched = useRef(0);
  useEffect(() => {
    if (!launch || launch.session <= launched.current) return;
    launched.current = launch.session;
    if (!actions.includes(launch.key)) return;
    // Reacting to a request from outside this component.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActive((current) => ({
      key: launch.key,
      open: true,
      session: (current?.session ?? 0) + 1,
    }));
  }, [launch, actions]);

  // N, then a letter: the menu is open, so the letter picks an action.
  useEffect(() => {
    if (!open) return;
    void loadActionSheet().catch(() => {}); // A head start; choosing an action tries again.
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target)) return;
      const key = quickActionForLetter(event.key, actions);
      if (!key) return;
      event.preventDefault();
      choose(key);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, actions, choose]);

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={onOpenChange}
        title="New"
        description={
          <>
            {onScreen
              ? `Opens linked to ${onScreen.ref}.`
              : "Create a record or log your work."}
            <span className="hidden md:inline"> Press a letter to choose.</span>
          </>
        }
        onCloseAutoFocus={(event) => {
          if (handingOver.current) {
            handingOver.current = false;
            event.preventDefault();
          }
        }}
      >
        <ul aria-label="Create or log" className="-mx-2 flex flex-col">
          {offered.map((action, index) => {
            const Icon = QUICK_ACTION_ICONS[action.key];
            return (
              <li
                key={action.key}
                className={
                  index === FIRST_GROUP
                    ? "mt-2 border-t border-line pt-2"
                    : undefined
                }
              >
                <button
                  type="button"
                  onClick={() => choose(action.key)}
                  aria-keyshortcuts={`N ${action.letter}`}
                  className="flex w-full min-w-0 items-start gap-3 rounded-control px-2 py-2.5 text-left hover:bg-surface-hover"
                >
                  <Icon
                    aria-hidden="true"
                    className="mt-0.5 size-[15px] shrink-0 text-ink-muted"
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-table font-semibold text-ink">
                      {action.label}
                    </span>
                    <span className="text-caption text-ink-muted">
                      {action.hint}
                    </span>
                  </span>
                  <Kbd>{action.letter}</Kbd>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      {active && (
        <ActionSheet
          key={active.session}
          action={active.key}
          open={active.open}
          onOpenChange={(next) =>
            setActive((current) =>
              current ? { ...current, open: next } : current,
            )
          }
          pathname={pathname}
        />
      )}
    </>
  );
}
