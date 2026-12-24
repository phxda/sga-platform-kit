# Design

How the SGA Platform looks and behaves. Every screen follows this file. It turns `plan/DESIGN-BRIEF.md` into rules; the tokens live in `src/styles/tokens.css`, and the reference screens are the prototypes at `/prototypes/dashboard`, `/prototypes/initiative` and `/prototypes/quick-log` (run `pnpm dev`).

## Direction: a working register

The platform is SGA's institutional record, so it should feel like a well-kept register: calm, exact, dense and fast. Heritage Blue carries the structure (sidebar, primary actions, selection); everything else is quiet blue-grey so status and content stand out. The memorable parts are deliberate and few:

- **The summary strip.** One continuous ruled panel of figures set in Source Serif 4, not seven floating cards.
- **Status glyphs.** Seven shapes that read in grayscale, used everywhere a status appears.
- **Record IDs.** `INI-0042` in IBM Plex Mono, the only monospace text, so IDs read as references people copy.

Everything else stays out of the way.

## Rules

### Color

- Use tokens only. `src/styles/tokens.css` is the only file allowed raw color values; a unit test fails on any hex, `rgb()`, `hsl()` or `oklch()` elsewhere in `src/`. The Tailwind palette is cleared, so `bg-blue-500` produces nothing.
- Each token is written once as `light-dark(light, dark)`. The theme follows the system unless `<html data-theme="light|dark">` forces it. Dark values are designed separately: deep navy surfaces, lighter status tints, a brighter brand blue for buttons.
- Every text/background pair passes WCAG AA (4.5:1 text, 3:1 borders, focus rings and marks) in both themes. `pnpm check:contrast` checks every pair; it also fails if a new color token is not covered by a rule in `src/styles/contrast.ts`.
- Status never relies on color alone: glyph plus label, always.

| Tailwind name                         | Use                                                                               |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| `canvas`                              | Page background behind panels                                                     |
| `surface`                             | Panels, tables, inputs                                                            |
| `surface-sunken`                      | Group headers in lists, "Before you reach out" panel, chips                       |
| `surface-raised`                      | Sheets, dialogs, menus                                                            |
| `surface-hover`, `surface-selected`   | Row hover; selected row or tab                                                    |
| `ink`, `ink-muted`, `ink-subtle`      | Primary text; secondary text and labels; placeholders and hints                   |
| `ink-link`, `ink-danger`              | Links and text actions; destructive text                                          |
| `line`, `line-strong`                 | Dividers (decorative); control borders (3:1)                                      |
| `brand`, `brand-hover`, `on-brand`    | Primary button, selected segment, active markers                                  |
| `sidebar*`, `on-sidebar*`, `spirit`   | Sidebar background, hover and active; its text; the Spirit Blue active-tab marker |
| `focus`                               | Focus ring (Spirit Blue in dark, a deepened Spirit Blue in light)                 |
| `danger`, `on-danger`                 | The abandon button only                                                           |
| `status-<kind>`, `status-<kind>-tint` | Status label and glyph; badge background                                          |
| `scrim`                               | Behind sheets and dialogs                                                         |

### Type

| Role                             | Face                                 | Tailwind                                                                 |
| -------------------------------- | ------------------------------------ | ------------------------------------------------------------------------ |
| Page title                       | Source Serif 4 600                   | `font-display text-title font-semibold` (31px)                           |
| Section and panel heads          | Source Serif 4 600                   | `font-display text-section` (23px) or `text-lead` (19px) `font-semibold` |
| Summary figures                  | Source Serif 4 600, tabular          | `font-display text-figure font-semibold tabular-nums` (36px)             |
| Body, form values                | Work Sans 400                        | `text-body` (16px)                                                       |
| Tables, lists, labels, buttons   | Work Sans 400–600                    | `text-table` (14px)                                                      |
| Captions, deltas, shortcut hints | Work Sans                            | `text-caption` (13px, the minimum)                                       |
| Record IDs only                  | IBM Plex Mono 500, no letter-spacing | `font-mono` (via `RecordId`)                                             |

- Source Serif 4 and Work Sans are the JHU brand serif and sans. Serif for titles and figures, sans for everything you act on, so the two never compete. No other family joins them.
- Tracking and wrapping belong to the roles: `globals.css` sets letter-spacing per role and `text-wrap: balance` on headings, `pretty` on paragraphs. Never add `tracking-*` to a component, and never to monospace.
- Fonts load through `next/font` in `src/styles/fonts.ts`. The default Tailwind sizes are cleared; use the named sizes above.
- Use `tabular-nums` wherever numbers line up: counts, dates in lists, percentages.
- Sentence case everywhere. No all-caps labels (the logo placeholder is the one exception). Keep prose under about 68 characters per line (`max-w-[68ch]`).

### Shape, space, elevation

- Radii: `rounded-control` (4px) for buttons, inputs, badges; `rounded-panel` (6px) for panels; `rounded-sheet` (8px) for floating surfaces. Avatars are the only circles.
- Panels are separated by a 1px `line` border on `canvas`, never by shadows. Only sheets, dialogs, menus and toasts cast a shadow (`shadow-sheet`, `shadow-popover`).
- Spacing comes from the Tailwind 4px scale. Gutters: 16px on phones, 24px on tablets, 32px from 1280px. Gaps between panels: 20px.

### Layout

- Working screens are left-aligned with a max width of 90rem; nothing is centered.
- Desktop (1024px and up): 16.5rem Heritage Blue sidebar with the eight tabs in spec order, `Logo` on top, collapse control at the bottom. Tablet (768–1023px): the sidebar shows icons only. Phone (under 768px): no sidebar; a bottom bar with Home, Initiatives, +New (center), Calendar, More.
- Top bar (56px): search trigger with `⌘K`, +New with `N`, notifications bell with count, account menu. On phones: logo, search icon, bell, avatar.
- Detail pages: main column plus a 18–22rem properties column from 1024px; one column on phones (properties after the content).
- Lists become stacked rows on phones. The page never scrolls sideways (Playwright checks this at 375px).

### Status glyphs

`StatusGlyph` (`src/components/ui/status-glyph.tsx`) draws one 16px shape per kind in `currentColor`. Custom statuses pass their kind.

| Kind         | Default label            | Glyph                            |
| ------------ | ------------------------ | -------------------------------- |
| proposed     | Proposed                 | dashed ring                      |
| planned      | Planned                  | open ring                        |
| active       | In Progress              | half-filled ring                 |
| attention    | Requires Attention       | warning triangle                 |
| paused       | On Hold                  | ring with pause bars             |
| done         | Completed                | filled circle with check cut out |
| discontinued | Abandoned / Discontinued | ring with diagonal strike        |

The glyph is `aria-hidden`; the label next to it is what assistive technology reads. Overdue and escalated markers reuse the attention glyph and color.

### Logo

`Logo` (`src/components/ui/logo.tsx`) shows the "SGA LOGO" square until an image URL is passed as `src` (Settings > Branding, task 8.1). Use `tone="sidebar"` on Heritage Blue.

### Icons

Radix Icons (`@radix-ui/react-icons`, 15px grid) only. Icons not in that set are drawn to match in `src/components/ui/icons.tsx` (currently `CommitteeIcon`). No emoji, no sparkle "AI" icons. Icon-only buttons need an `aria-label`.

### Interaction

- **Thirty seconds or less.** The quick log shows five fields: contact, channel (defaults to Email), subject, summary, status (defaults to Awaiting response). Date, time and responsible member default to now and the current user, shown as one line with "Change". Everything else sits behind "Add details".
- **Create in a side sheet.** +New opens a 32rem sheet from the right over the current page, pre-linked to the record on screen. On phones it fills the screen. Footer: "Draft saved" on the left, Cancel and the primary action on the right, primary named for what it does ("Log communication", never "Submit").
- **Edit in place.** Field values are their own click targets: hover or focus shows `surface-hover` and a pencil. No separate edit mode.
- **Undo, not "Are you sure?"** Edits and status changes save at once with an Undo toast. Only abandoning asks, inside the page, with a reason.
- **Keyboard first, never keyboard only.** Shortcut hints (`Kbd`) appear in buttons and tooltips from 768px; phones hide them. `⌘K` search, `N` new, `U` post update, `G` then a letter for tabs, `J`/`K` in lists.
- **Focus.** Every interactive element shows a 2px `focus` outline with 2px offset. On the sidebar the ring is Spirit Blue.
- **Motion.** 150ms for color changes, 200ms for sheets and toasts, `ease-standard`. Nothing decorative; reduced motion sets durations to zero.
- **Empty states teach.** Say what will appear and offer the one action that fills it ("What should the next person know? ... [Write handoff notes]").

### Writing

- Name things the way SGA does: initiative, communication, follow-up, Senator, committee, department.
- Buttons say exactly what happens: "Request update", "Log response", "Assign owner".
- Ages and dates are concrete: "No update for 23 days", "Due Oct 26, 4 days late", "Escalated Oct 20".
- Errors say what went wrong and how to fix it. No apologies, no "Oops".

### Dates

Every date a user sees is American: month name first, then day, then year. This holds for pages, emails, PDFs, CSV exports and placeholder copy alike.

| Form    | Example          | Use for                                                      | Helper              |
| ------- | ---------------- | ------------------------------------------------------------ | ------------------- |
| Long    | October 30, 2026 | Headings, emails, letters, PDF reports                       | `formatDateLong`    |
| Medium  | Oct 30, 2026     | Table cells and field values that need the year              | `formatDate`        |
| Short   | Oct 30           | Lists and prose within the current term                      | `formatDateShort`   |
| Weekday | Fri, Nov 6       | Due dates, upcoming deadlines (the DatePicker adds the year) | `formatDateWeekday` |
| Time    | Oct 26, 4:12 PM  | Activity and audit entries                                   | `formatDateTime`    |
| Numeric | 10/30/2026       | Only where a numeric date is unavoidable; always MM/DD/YYYY  | `formatDateNumeric` |

| Do                                     | Don't                                    |
| -------------------------------------- | ---------------------------------------- |
| October 30, 2026                       | 30 October 2026                          |
| Oct 30                                 | 30 Oct                                   |
| Fri, Nov 6                             | Fri 6 Nov                                |
| Through Friday, October 30             | Through Friday 30 October                |
| Dec 5 to Dec 18; Aug 24 – Dec 18, 2026 | 5 to 18 Dec; 24 Aug – 18 Dec 2026        |
| 10/30/2026                             | 30/10/2026, 2026-10-30 in anything shown |

Format dates with the helpers in `src/lib/dates.ts` (en-US, Baltimore time), never with `toLocaleDateString()` without a locale or with hand-built strings. The helpers treat a date-only value such as `"2026-10-30"` as a calendar day, so a Postgres `date` column never slips back a day. Times use a 12-hour clock with AM/PM.

## Do and don't

| Do                                                                       | Don't                                                                                     |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| One ruled strip of seven figures with labels and change vs. last term    | Seven rounded cards with drop shadows and gradient icons                                  |
| `<Status kind="attention" />`: triangle + "Requires Attention" on a tint | A red dot, or colored text with no glyph                                                  |
| `INI-0042` in Plex Mono with a copy button                               | Plex Mono for dates, counts or labels                                                     |
| "Home Dashboard" as a plain left-aligned title                           | "Welcome back, Owen 👋" or a centered hero                                                |
| Group headers on `surface-sunken` inside one panel                       | A separate card per group                                                                 |
| `bg-surface text-ink border-line`                                        | `bg-white text-gray-900 border-gray-200`, `#002D72` in a component                        |
| `buttonClass("quiet", "md", true)` for an icon button                    | `cx(buttonClass(), "px-0")`: Tailwind sorts by stylesheet order, so the override may lose |
| "Not set. Required when completed or abandoned."                         | An empty field with no explanation                                                        |
| Hairline dividers and whitespace for grouping                            | Glass, blur, gradients, or Inter                                                          |

## Component inventory for task 2.2

Build these in `src/components/ui` on Radix primitives and the tokens above. The prototype-only versions in `src/app/prototypes/_components/bits.tsx` show the intended look; 2.2 replaces them.

| Component                  | Notes from the prototypes                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Button                     | Variants: primary (brand), secondary (surface + `line-strong` border), ghost (link color), quiet (muted text, hover surface), danger. Sizes sm (32px) and md (36px). Optional `Kbd` hint. |
| IconButton                 | Square 32/36px, required `aria-label`, tooltip with shortcut.                                                                                                                             |
| TextField, TextArea        | 40px tall in sheets, `line-strong` border, `surface` fill, label above with "(required)" in muted text, hint below.                                                                       |
| Select                     | Native-feeling trigger matching TextField with a chevron; Radix Select menu on `surface-raised`.                                                                                          |
| Combobox                   | Search icon left, clear button right, results list; contact combobox shows title and ID under the value.                                                                                  |
| MemberOrCommitteePicker    | Mixed list: people as `PersonChip`, committees as `CommitteeChip` (initials in a square).                                                                                                 |
| DatePicker                 | Text entry ("Fri, Nov 6, 2026") plus calendar popover. `warnPast` on due and target dates.                                                                                                |
| Checkbox                   | 16px, brand when checked.                                                                                                                                                                 |
| Segmented control          | Channel picker: equal segments in a bordered track, selected segment brand-filled. (Part of the form set; build alongside Tabs.)                                                          |
| Tabs                       | Compact text tabs, selected on `surface-selected`.                                                                                                                                        |
| Sheet                      | Right side, 32rem, `surface-raised`, `shadow-sheet`, header with title and close (Esc), scrolling body, sticky footer with draft state. Full screen under 768px.                          |
| Dialog                     | Centered, `rounded-sheet`, used only for abandon.                                                                                                                                         |
| Toast with Undo            | Bottom left (above the bottom bar on phones), 200ms in, Undo action.                                                                                                                      |
| Tooltip with shortcut hint | Label plus `Kbd`.                                                                                                                                                                         |
| StatusBadge                | `StatusGlyph` + label, tinted (`status-<kind>-tint`) or bare; sizes sm and md.                                                                                                            |
| OutcomeBadge               | Outcome label with a neutral glyph-free style; "Not set" state with its explanation.                                                                                                      |
| RecordRef                  | Plex Mono ID, optional copy button, optional link.                                                                                                                                        |
| PersonChip                 | 22–28px initials avatar plus name, optional role in muted text.                                                                                                                           |
| DataTable shell            | TanStack Table; 14px rows, sunken group headers, hover rows, stacked rows on phones.                                                                                                      |
| EmptyState                 | One sentence on what will appear, one action.                                                                                                                                             |
| Breadcrumb                 | Above every detail, new and edit page title: "Initiatives / INI-0042". Earlier steps are quiet links; the last is the page. (Added in 10.3.)                                              |
| Skeleton                   | `surface-sunken` blocks, no shimmer under reduced motion.                                                                                                                                 |
| Avatar                     | Initials on `surface-selected`, or an image.                                                                                                                                              |

Built in 2.2: every component above in `src/components/ui` (one file each, `cx` in `src/lib/cx.ts`), shown in every state at `/dev/components` (only when `APP_ENV=local`; any other value answers 404). The prototype-only `bits.tsx` is gone; the prototypes use the real components.

Already built in 2.1: `StatusGlyph`, `Logo`, `CommitteeIcon`, the tokens, the Tailwind theme and the fonts.

## Checks

- `pnpm check:contrast`: WCAG AA for every token pair, both themes.
- `pnpm test`: also fails on raw colors outside `tokens.css`.
- `pnpm test:e2e`: the prototypes at 1440px and 375px in both themes, with no console errors and no sideways scroll.
