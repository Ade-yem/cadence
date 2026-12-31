# Cadence Ops design system

Source of truth for the look and feel of every Cadence frontend (`apps/app`, `apps/admin`, and shared components in `packages/ui`). Derived from the Stitch "Cadence Ops" design system. Tokens live in [`packages/ui/src/styles/variables.css`](packages/ui/src/styles/variables.css); Tailwind wiring lives in each app's `src/styles/global.css`.

> `apps/marketing` is not yet migrated. It deliberately keeps its previous palette and Figtree typography through a local override in its `global.css`. Migrate it as a separate task.

## Principles

Cadence is an offline-first, shift-based inventory and sales reconciliation tool. The interface is calm, trustworthy and operationally grounded; never flashy or cluttered.

- **Quiet by default:** neutral surfaces, 1px borders and one accent. Teal marks the main action and the current page; nothing else is decorative.
- **Colour means status:** green is finished or matching, amber is waiting for someone, red is wrong or missing. Always with words, never colour alone.
- **Figures show their working:** wherever cash or stock has to add up, show the sum (`BalanceLine`), not just the answer.
- **Tables use the full width of the page.** Forms sit beside a summary panel.

## Colour

Use semantic roles, not hex values. Roles swap automatically in dark mode (`.dark` or `[data-theme='dark']` on an ancestor).

| Role                                    | Light                             | Use                                     |
| --------------------------------------- | --------------------------------- | --------------------------------------- |
| `primary` / `on-primary`                | `#0A4A43` / `#FFFFFF`             | Main action, current page, links        |
| `primary-container`                     | `#00322D`                         | Main action, hover and pressed          |
| `primary-tint`                          | `#E6EFED`                         | Selected row, tab or option             |
| `background` = `surface`                | `#F6F7F7`                         | Page                                    |
| `surface-container-lowest`              | `#FFFFFF`                         | Panels, tables, forms                   |
| `surface-container-low` / `-` / `-high` | `#EFF1F1` / `#E6E9E8` / `#DBDFDE` | Read-only inputs, neutral status, hover |
| `on-surface` / `on-surface-variant`     | `#161A19` / `#55605D`             | Text / labels and supporting text       |
| `outline` / `outline-variant`           | `#7F8986` / `#E1E5E4`             | Input borders / dividers                |
| `sage-tint` / `sage-ink`                | `#E7F4EC` / `#1A6E46`             | Finished, matches                       |
| `wait-tint` / `wait-ink`                | `#FCF2DB` / `#7A4F00`             | Waiting for someone                     |
| `error-container` / `error`             | `#FCEBEA` / `#B01818`             | Wrong, missing, refused                 |

Dark values live beside these in `variables.css`. `secondary`, `tertiary` and `copper-accent` remain only for the platform admin app; do not use them in `apps/app`.

Rules:

- Tailwind utilities: `bg-primary`, `text-on-surface`, `border-outline-variant`, `bg-surface-container-lowest`, etc. CSS: `var(--cd-primary)`, `var(--cd-on-surface)`, etc.
- Operational states keep fixed meaning: open `#7A4F00`, balanced `#1A6E46`, unbalanced `#B01818` (`status-open`, `status-balanced`, `status-unbalanced`).
- Legacy names (`oven-black`, `verdigris`, `verdigris-lift`, `copper`, `flour`, `ledger`, `rule`, `dark-*`) still exist as static aliases of this palette so older components keep working. **Do not use them in new code**, and migrate them when you touch a component. Mapping: `oven-black`→`on-surface`, `verdigris`→`primary`, `verdigris-lift`→`primary-container`, `copper`→`tertiary`, `flour`→`background`, `ledger`→`surface-container-low`, `rule`→`outline-variant`.
- Do not hard-code hex values in components. Meet WCAG AA contrast; never convey state by colour alone.

## Typography

Geist (400/500/600) for everything, headings and figures included. Geist Mono only for codes a person has to copy. Space Grotesk appears only inside the logo artwork.

Fonts are self-hosted from `public/fonts` and declared in `src/styles/fonts.css`. All numeric metrics use `tabular-nums`.

| Token (`text-*`)                              | Family     | Size / line   | Weight | Tracking     |
| --------------------------------------------- | ---------- | ------------- | ------ | ------------ |
| `display-lg` (`display-lg-mobile` below `lg`) | Geist      | 40/46 (30/36) | 700    | -0.75 (-0.5) |
| `headline-lg`                                 | Geist      | 28/34         | 600    | -0.4         |
| `headline-md`                                 | Geist      | 22/28         | 600    | -0.25        |
| `title-lg`                                    | Geist      | 18/24         | 600    | -0.1         |
| `title-md`                                    | Geist      | 15/20         | 600    | 0            |
| `body-lg`                                     | Geist      | 16/24         | 400    | 0            |
| `body-md`                                     | Geist      | 14/20         | 400    | 0            |
| `label-lg`                                    | Geist      | 14/20         | 600    | 0            |
| `label-md`                                    | Geist      | 12/16         | 500    | 0.1          |
| `label-sm`                                    | Geist      | 11/14         | 500    | 0.2          |
| `mono-sm`                                     | Geist Mono | 12/16         | 500    | 0            |

## Layout and spacing

- Strict 4px/8px grid. Spacing tokens: `gutter-xs` 4, `gutter-sm` 8, `gutter-md` 16, `gutter-lg` 24, `gutter-xl` 32, `section` 48, `page-margin` 24 (e.g. `p-gutter-lg`, `gap-gutter-md`).
- Auth and split-screen views use a centred max-width grid (`max-w-6xl`), 2 columns from `lg:` and a single stacked column below.

## Elevation and shape

- Panels: `surface-container-lowest` with a 1px `outline-variant` border and no shadow. Only things that float (dialogs, drawers, menus, toasts) have one.
- Radii: 6 status labels, 8 buttons and inputs, 10 panels, 12 dialogs.

## Motion

Crisp, purposeful, rhythmic. Animate only `transform`, `opacity` and colour. Every animation must respect `prefers-reduced-motion` (handled in [`motion.css`](packages/ui/src/styles/motion.css) for the shared classes).

| Token           | Duration              | Easing                                                 | Use                                                   |
| --------------- | --------------------- | ------------------------------------------------------ | ----------------------------------------------------- |
| `state-change`  | 150ms                 | `cubic-bezier(0.2, 0, 0, 1)` (`ease-state-change`)     | Hover, focus and press feedback on buttons and inputs |
| `surface-enter` | 450ms                 | `cubic-bezier(0.16, 1, 0.3, 1)` (`ease-surface-enter`) | Page and card entrances (upward deceleration)         |
| `stagger-step`  | 380ms, +80ms per step | `cubic-bezier(0.16, 1, 0.3, 1)`                        | Staggered entrances                                   |

Shared classes from `motion.css`: `anim-fade-up-1/2/3`, `anim-fade-up-card`, `anim-underline`, `anim-stroke`, `anim-ken-burns`, `anim-float-card`, `anim-pulse-dot`, `anim-spin`.

## Modal

One modal serves every app: `Modal` from `@repo/ui/component/Modal`. Never hand-roll a dialog (`fixed inset-0` with `role="dialog"`, `<dialog>` or a custom Escape handler); a test fails if one appears outside `packages/ui`.

- **Frame.** A scrim (`--cd-scrim`), a `surface-container-lowest` panel with `border-outline-variant`, `rounded-xl` and `--cd-shadow-overlay`. Fixed header (title, optional description, close button), a body that scrolls on its own, and an optional fixed footer. Layer: `--z-modal`.
- **Sizes.** `sm` 28 rem (confirmations), `md` 36 rem (forms), `lg` 48 rem (record details), `xl` 64 rem (wide tables).
- **Placement.** `center` is the default. `side` is a right-hand panel for quick entry (for example Record cash).
- **Mobile.** Under 640 px a centre modal becomes a bottom sheet and a side modal becomes full-screen.
- **Behaviour.** Focus is trapped and returned to the opener. Escape and the scrim close it unless `dismissible={false}`; nothing closes it while `busy`. The page behind is locked and hidden from assistive technology. Stacked modals close top-first.
- **Helpers.** `ModalSection`, `ModalFacts` and `ModalFooter` for layout, and `ConfirmModal` for confirmations. Destructive confirms use the `error` role and focus Cancel first.
- **Motion.** `anim-modal-*` classes in `motion.css`, off under `prefers-reduced-motion`.
- **Content.** Callers pass content as children. The modal knows nothing about orders, forms or data.

## App shell

`AppShell` from `@repo/ui/kit` is the frame around every signed-in page. Pages pass in the links the person may open; the shell never decides access.

- **Computer:** a sidebar with the Cadence mark, the business and place, grouped links, and the person at the foot. "Log out" is always visible; other personal pages open from the name.
- **Phone:** a top bar, up to four shortcuts and "Menu", which opens every page in a `Modal` with `placement="left"`. Give a link a `short` label when its name is longer than about ten letters.
- **Groups:** Overview stands alone, then daily work, set-up, and records or business pages.
- **Before the shell:** `cd-solo` is one centred card for a page seen outside the app, such as an invitation. `cd-splash` is shown once after login.

## Voice and content

Direct, operational and reassuring. Sentence case for headings and labels; verb-led actions (`Sign in to Cadence`, `Reset password`); concise helper text that keeps people focused on starting their shift.

## Components

Reuse before building. Brand and auth building blocks live in `packages/ui`:

- `Logo` (`@repo/ui/component/Logo`): **the only way to render the Cadence logo.** Never inline the mark or wordmark, never re-create it from text. Light/dark/tagline variants; logo SVGs have transparent backgrounds so they sit on any surface.
- `AuthSplitLayout`: split hero + elevated card page used by sign in and registration.
- `AuthField`: labelled input with leading icon, trailing control and inline error.
- `AuthSubmitButton`: primary full-width action with loading spinner.
- `AuthNotice`: inline error/success/info banner.

### The kit (`@repo/ui/kit`)

Every page in `apps/app` is built from these. If a page needs something new, add it to the kit first, with a test in `apps/app/src/components/__tests__/kit.test.tsx`. Styles are the `cd-*` classes in [`components.css`](packages/ui/src/styles/components.css).

| Need             | Use                                                                                                                                                                                                     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Page heading     | `PageHeader`: one `h1`, an optional line of help, at most one primary action                                                                                                                            |
| Grouping         | `Panel`, `Columns`, `PanelSplit` for lines with their action beside them in one panel, `Section` for a titled part of a drawer                                                                          |
| Actions          | `Button`, `ButtonLink`, `IconButton`. Tones: primary, default, plain, danger. `busy` blocks a second press                                                                                              |
| Forms            | `TextField`, `MoneyField`, `QuantityField`, `SelectField`, `TextAreaField`, `CheckField`, `SearchField`, `ChoiceField` for two or three visible choices, `ComboField` to find one record in a long list |
| Lists            | `DataTable` (loading, empty and failed states are required, rows become two-line entries on a phone), `Pager`                                                                                           |
| Pages in a set   | `PageTabs`: two or three pages that belong together, each with its own address                                                                                                                          |
| Days and shifts  | `DayField` for one day with the days either side a tap away. `Roster` for who works when: an open shift is a dashed box that asks to be filled                                                          |
| Filters          | `FilterTabs`, `FilterBar`                                                                                                                                                                               |
| Selling lines    | `ProductLines` and `ProductLine`: price, typed quantity and amount; `TotalBar` keeps the total in view on a phone                                                                                       |
| Lines to fill in | `FormLines`, `FormLine`, `LineCell`: a heading row on a wide screen, labels above each field on a phone. `LineCell strong` for the one figure a line is about, such as how many to pack                 |
| Status           | `Status`: words on a tint. `ShiftLine` for who is on shift. `Shortfall` for a figure below what it should be, always with the word or sign that says so                                                 |
| Figures          | `BalanceLine` for a sum, `Facts` for label and value pairs                                                                                                                                              |
| Work waiting     | `WorkList`                                                                                                                                                                                              |
| History          | `HistoryList`                                                                                                                                                                                           |
| Messages         | `Notice` for something on the page, `EmptyMessage` for nothing yet                                                                                                                                      |
| Drawers, dialogs | `Modal`, `ModalFooter`, `ConfirmModal`                                                                                                                                                                  |

Rules:

- **Errors stay beside the field or form they belong to until fixed.** Toasts are for success only, at the top centre, clear of page actions.
- `Pager` hides itself when everything fits on one page.
- `rowLink` returns `null` for a row that has nothing to open. It then looks and acts like plain text.
- When a list repeats a short button such as "Order", give each `ButtonLink` an `aria-label` that names its row.
- A page never shows a spinner alone: say what is loading, and offer "Try again" when it fails.
- Under 760px, controls are at least 44px tall and nothing scrolls sideways.
- Charts have one series in `primary`, a figure on hover and focus, and a table with the same figures.

Older classes (`sw-`, `pg-`, `ov-`, `.rx`) are being replaced area by area. Do not add to them.

## Assets

- Logos: `packages/ui/src/assets/`. Wordmark text is outlined in Space Grotesk so it renders identically inside `<img>`.
- Auth hero artwork: `packages/ui/src/assets/auth-hero.webp`.
- Business admin kit additions (`packages/ui/src/kit/`):
  - `PeriodFigure` and `BarChart` (`display.tsx`) for Reports: single-series plain-element bars paired with an accessible data table holding the same figures (`ADM-06.6`).
  - `LevelChoice` (`fields.tsx`) for Roles: accessible radio group for `No access`, `See`, and `See and do` (`ADM-09.2`).
