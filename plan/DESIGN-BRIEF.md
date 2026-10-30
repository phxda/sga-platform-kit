# Design brief

Task 2.1 turns this into tokens, `DESIGN.md` and prototypes. Every frontend task follows it. Load the `frontend-design` skill for UI work if it is available.

The spec's success depends on senators choosing to use this every week, so the interface is the product. It should not look like generic AI-generated software.

## The idea: a working record, not a project tool

This is SGA's institutional record. It should feel calm, exact and fast, closer to a well-kept register than a startup task app. Information density is a feature; speed of entry is the main feature. Reference points for behavior, not looks: Linear's keyboard speed, Stripe's dense but readable tables, the clarity of the U.S. Web Design System.

## Type

- **Libre Franklin** (600, 800) for page titles and section heads. Franklin Gothic has a long history in American civic and newspaper type.
- **Public Sans** (400–700) for all interface text. Built for government interfaces, readable at small sizes.
- **IBM Plex Mono** (500) only for record IDs like `INI-0042`, so they read as references people copy.
- Load with `next/font/google`. Tabular numerals wherever numbers line up. Body 15–16px, tables 13.5–14px, nothing under 12px.

## Color

- JHU Heritage Blue `#002D72` is the structural color: sidebar, primary buttons, selected states. Spirit Blue `#68ACE5` for focus rings and highlights.
- Neutrals are greys tinted slightly toward blue.
- Status colors are muted and always paired with a glyph and a text label. Nothing communicates by color alone.
- Full dark mode from day one, designed rather than inverted. Every token passes WCAG AA in both themes.

## Status glyphs

Each status kind has a shape that reads in grayscale. Custom statuses inherit their kind's glyph.

| Kind | Glyph |
|---|---|
| proposed | dashed ring |
| planned | open ring |
| active | half-filled ring |
| attention | warning triangle |
| paused | ring with pause bars |
| done | filled circle with check |
| discontinued | ring with a diagonal strike |

## Logo

Until SGA supplies one (D8), render a square placeholder with the text "SGA LOGO". The `Logo` component reads the branding setting and shows the uploaded image when present.

## Interaction principles

- **Thirty seconds or less.** A routine email log shows five fields: contact (search; fills in department), channel (defaults to Email), subject, summary, status (defaults to Awaiting response). Date, time and responsible member default to now and the current user. Everything else is behind "Add details."
- **Create in a side sheet, not a new page.** +New opens a sheet over the current page and pre-links the record on screen. On phones the sheet fills the screen.
- **Edit in place.** Detail pages are editable field by field. No separate edit mode.
- **Undo instead of "Are you sure?"** Edits and status changes save immediately with an Undo toast. Only abandon asks for confirmation (and a reason), inside the page.
- **Keyboard first, never keyboard only.** `⌘K` search, `N` new, `U` post update, `G` then a letter to switch tabs, `J`/`K` in lists. Shortcuts shown in tooltips and the palette; every action also works by tap.
- **Drafts never get lost.** Forms autosave locally and show "Draft saved."
- **Empty states teach.** Each says what will appear and offers the one action that fills it.
- **Motion is functional.** 150–200ms for sheets and toasts. No decorative animation. Respect reduced motion.

## Navigation

Desktop: fixed left sidebar with the eight tabs in spec order (Home Dashboard, Initiatives, Communications, Committees, Contacts and Departments, Reports and Analytics, Calendar and Follow-Ups, Settings and Administration), collapsible to icons, tabs the user can't access hidden. My Work is reached from the account menu and the Home page. Top bar: search, +New, notifications, account menu.

Phone: bottom bar with Home, Initiatives, +New (center), Calendar, More. Tables become stacked rows; the kanban becomes a list grouped by status. The page never scrolls sideways.

## Dashboard layout

1. Filter bar (period defaults to current term; chips for the other filters).
2. Seven summary cards in one strip (two-column grid on phones): count, label, change vs. previous period, click-through.
3. Left two-thirds: "Needs attention", grouped by the spec's five types, each row with a direct action (Request update, Assign owner). Right third: status distribution as a labeled horizontal stacked bar with glyphs, then outcome distribution.
4. Recently completed and upcoming deadlines.

## Why senators will use it

Through features the spec already requires: no spreadsheets because the platform compiles their record (their own Senator report in My Work), "Before you reach out" saves them from duplicate or awkward outreach, and quick logging is faster than writing the note anywhere else.

## Not allowed

Gradient heroes, glass effects, emoji as icons, "Welcome back 👋" headers, sparkle "AI" icons, large rounded shadowed cards on every block, component-library default styling left unchanged, centered layouts on working screens, Inter as the UI face.
