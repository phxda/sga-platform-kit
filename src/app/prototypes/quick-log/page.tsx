import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  Cross2Icon,
  Link2Icon,
  MagnifyingGlassIcon,
} from "@radix-ui/react-icons";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { buttonClass } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { RecordRef } from "@/components/ui/record-ref";
import { cx } from "@/lib/cx";
import { people } from "../_components/data";
import { InitiativeView } from "../_components/initiative-view";
import { PrototypeShell } from "../_components/shell";

export const metadata: Metadata = { title: "Quick log prototype" };

const inputClass =
  "w-full rounded-control border border-line-strong bg-surface px-3 text-body text-ink placeholder:text-ink-subtle hover:border-ink-muted";

function Field({
  id,
  label,
  required = false,
  hint,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-table font-semibold text-ink">
        {label}
        {required && (
          <span className="font-normal text-ink-muted"> (required)</span>
        )}
      </label>
      {children}
      {hint && <div className="text-table text-ink-muted">{hint}</div>}
    </div>
  );
}

function ContactField() {
  return (
    <Field
      id="contact"
      label="Who did you contact?"
      required
      hint="Department filled in from the contact: Sheridan Libraries"
    >
      <div className="relative">
        <MagnifyingGlassIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-muted"
        />
        <input
          id="contact"
          role="combobox"
          aria-expanded="false"
          aria-controls="contact-results"
          aria-autocomplete="list"
          defaultValue="Elena Vasquez"
          className={cx(inputClass, "h-10 pr-9 pl-9 font-medium")}
        />
        <button
          type="button"
          aria-label="Clear contact"
          className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
        >
          <Cross2Icon aria-hidden="true" />
        </button>
        <ul id="contact-results" hidden />
      </div>
      <p className="-mt-0.5 text-table text-ink-muted">
        Associate Director, Access Services
        <RecordRef id="CON-0031" className="ml-2" />
      </p>
    </Field>
  );
}

/** Compact "Before you reach out" context for the chosen contact (full panel is task 3.12). */
function BeforeYouReachOut() {
  return (
    <section
      aria-labelledby="before-reach-out"
      className="rounded-panel border border-line bg-surface-sunken px-3.5 py-3"
    >
      <h3 id="before-reach-out" className="text-table font-semibold text-ink">
        Before you reach out to Elena
      </h3>
      <ul className="mt-1.5 flex flex-col gap-1.5 text-table text-ink">
        <li className="flex gap-2">
          <span className="w-24 shrink-0 text-ink-muted">Last contact</span>
          <span>
            Oct 9, meeting with you and Grace Liu. <RecordRef id="COM-0101" />
          </span>
        </li>
        <li className="flex gap-2">
          <span className="w-24 shrink-0 text-ink-muted">Open promise</span>
          <span className="flex flex-col">
            <span>Elena to send the overnight staffing cost estimate.</span>
            <span className="inline-flex items-center gap-1 font-semibold text-status-attention">
              <StatusGlyph kind="attention" size={13} />
              Was due Oct 23
            </span>
          </span>
        </li>
        <li className="flex gap-2">
          <span className="w-24 shrink-0 text-ink-muted">Relationship</span>
          <span>Hannah Kim, Sheridan Libraries liaison</span>
        </li>
      </ul>
      <a
        href="#"
        className="mt-2 inline-block text-table font-medium text-ink-link hover:underline"
      >
        All 4 communications with Elena
      </a>
    </section>
  );
}

const CHANNELS = ["Email", "Meeting", "Call", "Other"];

function ChannelField() {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-table font-semibold text-ink">
        Channel <span className="font-normal text-ink-muted">(required)</span>
      </legend>
      <div className="grid grid-cols-4 rounded-control border border-line-strong bg-surface p-0.5">
        {CHANNELS.map((channel) => (
          <label
            key={channel}
            className="relative flex h-8 cursor-pointer items-center justify-center rounded-[3px] text-table font-medium text-ink-muted has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-focus hover:text-ink has-checked:hover:text-on-brand"
          >
            <input
              type="radio"
              name="channel"
              value={channel}
              defaultChecked={channel === "Email"}
              className="sr-only"
            />
            {channel}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function DetailsDisclosure() {
  const extras = [
    "Members involved",
    "Response received",
    "Questions or requests raised",
    "Commitments by either party",
    "Next action and follow-up deadline",
    "Link to the original email or notes",
  ];
  return (
    <details className="group border-t border-line pt-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-table font-semibold text-ink-link hover:underline [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden="true"
          className="transition-transform duration-150 group-open:rotate-90"
        />
        Add details
        <span className="font-normal text-ink-muted">
          follow-up, commitments, response, link
        </span>
      </summary>
      <div className="mt-3 flex flex-col gap-4">
        <Field id="follow-up" label="Follow-up deadline">
          <input
            id="follow-up"
            type="text"
            defaultValue="Fri, Nov 6"
            className={cx(inputClass, "h-10")}
          />
        </Field>
        <Field id="commitments" label="Commitments by either party">
          <textarea
            id="commitments"
            rows={2}
            placeholder="Who promised what, and by when"
            className={cx(inputClass, "py-2")}
          />
        </Field>
        <ul className="flex flex-wrap gap-2">
          {extras
            .filter(
              (e) => !e.startsWith("Commitments") && !e.startsWith("Next"),
            )
            .map((extra) => (
              <li key={extra}>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-control border border-dashed border-line-strong px-2.5 text-table text-ink-muted hover:border-solid hover:text-ink"
                >
                  {extra}
                </button>
              </li>
            ))}
        </ul>
      </div>
    </details>
  );
}

function LogSheet() {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-title"
      className="fixed inset-0 z-50 flex flex-col bg-surface-raised md:inset-y-0 md:right-0 md:left-auto md:w-[32rem] md:border-l md:border-line md:shadow-sheet"
    >
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2
            id="log-title"
            className="font-display text-section font-semibold tracking-[-0.01em] text-ink"
          >
            Log communication
          </h2>
          <p className="mt-0.5 text-table text-ink-muted">
            Logged by you, today at 2:15 PM.{" "}
            <button
              type="button"
              className="font-medium text-ink-link hover:underline"
            >
              Change
            </button>
          </p>
        </div>
        <button
          type="button"
          aria-label="Close (Esc)"
          title="Close (Esc)"
          className={cx(buttonClass("quiet", "md", true), "-mr-2")}
        >
          <Cross2Icon aria-hidden="true" className="size-[18px]" />
        </button>
      </header>

      <form className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-5 py-5">
          <ContactField />
          <BeforeYouReachOut />
          <ChannelField />
          <Field id="subject" label="Subject and purpose" required>
            <input
              id="subject"
              defaultValue="Follow-up: overnight staffing cost estimate"
              className={cx(inputClass, "h-10")}
            />
          </Field>
          <Field id="summary" label="What happened" required>
            <textarea
              id="summary"
              rows={3}
              defaultValue="Asked Elena for the staffing cost estimate she offered on Oct 9, so Owen has a number for the Provost meeting on Nov 9."
              className={cx(inputClass, "py-2 leading-snug")}
            />
          </Field>
          <Field id="status" label="Status" required>
            <div className="relative">
              <select
                id="status"
                defaultValue="Awaiting response"
                className={cx(inputClass, "h-10 appearance-none pr-9")}
              >
                <option>Awaiting response</option>
                <option>Responded</option>
                <option>Follow-up needed</option>
                <option>Closed</option>
              </select>
              <ChevronDownIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-ink-muted"
              />
            </div>
          </Field>

          <div className="flex flex-col gap-1.5">
            <span className="text-table font-semibold text-ink">Linked to</span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex max-w-full items-center gap-2 rounded-control border border-line bg-surface-sunken py-1 pr-1 pl-2.5 text-table">
                <RecordRef id="INI-0042" />
                <span className="truncate text-ink">
                  Extend Brody Learning Commons hours during finals
                </span>
                <button
                  type="button"
                  aria-label="Unlink INI-0042"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <Cross2Icon aria-hidden="true" />
                </button>
              </span>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-table font-medium text-ink-link hover:bg-surface-hover"
              >
                <Link2Icon aria-hidden="true" />
                Link a record
              </button>
            </div>
          </div>

          <DetailsDisclosure />
        </div>

        <footer className="flex items-center gap-3 border-t border-line px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <span
            role="status"
            className="mr-auto inline-flex items-center gap-1.5 text-table text-ink-muted"
          >
            <CheckIcon aria-hidden="true" />
            Draft saved
          </span>
          <span className="hidden sm:block">
            <button type="button" className={buttonClass("secondary")}>
              Cancel
            </button>
          </span>
          <button type="submit" className={buttonClass("primary")}>
            Log communication
            <Kbd tone="brand">⌘↵</Kbd>
          </button>
        </footer>
      </form>
    </div>
  );
}

export default function QuickLogPrototype() {
  return (
    <>
      <div inert>
        <PrototypeShell
          current="initiatives"
          user={people.maya}
          notifications={1}
        >
          <InitiativeView />
        </PrototypeShell>
      </div>
      <div aria-hidden="true" className="fixed inset-0 z-40 bg-scrim" />
      <LogSheet />
    </>
  );
}
