# Cadence Ops design system

Source of truth for the look and feel of every Cadence frontend (`apps/app`, `apps/admin`, and shared components in `packages/ui`). Derived from the Stitch "Cadence Ops" design system. Tokens live in [`packages/ui/src/styles/variables.css`](packages/ui/src/styles/variables.css); Tailwind wiring lives in each app's `src/styles/global.css`.

> `apps/marketing` is not yet migrated. It deliberately keeps its previous palette and Figtree typography through a local override in its `global.css`. Migrate it as a separate task.

## Principles

Cadence is an offline-first, shift-based inventory and sales reconciliation tool. The interface is calm, trustworthy and operationally grounded; never flashy or cluttered.

- **Minimalism + corporate structure:** generous whitespace, crisp 1px structural borders, clear type hierarchy, purposeful micro-interactions.
- **Warm canvas, deep brand colour:** Linen Cream surfaces reduce eye strain on long floor shifts; Deep Forest-Teal anchors primary actions and brand; Copper-Amber is a sparing warm accent.
- **Tonal layers over shadows:** depth comes from surface steps and 1px `outline-variant` borders, not heavy drop shadows.

## Colour

Use semantic roles, not hex values. Roles swap automatically in dark mode (`.dark` or `[data-theme='dark']` on an ancestor).

| Role                                         | Light                             | Dark                              | Use                                                                        |
| -------------------------------------------- | --------------------------------- | --------------------------------- | -------------------------------------------------------------------------- |
| `primary` / `on-primary`                     | `#0A4A43` / `#FFFFFF`             | `#99D1C8` / `#003732`             | Primary CTAs, brand marks, active focus                                    |
| `primary-container` / `on-primary-container` | `#00322D` / `#B4EEE4`             | `#0A4A43` / `#B4EEE4`             | Primary hover/pressed, tonal brand surfaces                                |
| `secondary` / `secondary-container`          | `#4E625F` / `#CEE4DF`             | `#B5CBC6` / `#364B47`             | Secondary actions, selected chips, text selection                          |
| `tertiary` / `tertiary-container`            | `#8C4A1E` / `#FFEDE8`             | `#FCB6A0` / `#643525`             | Warm emphasis, plan/status pills                                           |
| `error` / `error-container`                  | `#BA1A1A` / `#FFDAD6`             | `#FFB4AB` / `#93000A`             | Errors and unbalanced states                                               |
| `background` = `surface`                     | `#F4F1EA`                         | `#0E1614`                         | Page canvas                                                                |
| `surface-container-lowest`                   | `#FFFFFF`                         | `#0A100E`                         | Cards and form containers                                                  |
| `surface-container-low` / `-` / `-high`      | `#EDE9DF` / `#E6E1D5` / `#DDD7C9` | `#16201D` / `#1D2824` / `#26332E` | Stepped tonal layers, hover fills                                          |
| `on-surface` / `on-surface-variant`          | `#1A1D1B` / `#4A524E`             | `#F4F1EA` / `#B5C2BD`             | Primary / secondary text                                                   |
| `outline` / `outline-variant`                | `#737B77` / `#D8D3C6`             | `#7D8B86` / `#2E3B36`             | Strong / hairline borders                                                  |
| `copper-accent`                              | `#B86B35`                         | `#B86B35`                         | Decorative underlines, subtle highlights (not for body text)               |
| `sage-tint` / `sage-ink`                     | `#E8F5EE` / `#1D7A4E`             | `#16302A` / `#8FD9B2`             | Success/confirmation banners (dark values derived, not in the source file) |

Rules:

- Tailwind utilities: `bg-primary`, `text-on-surface`, `border-outline-variant`, `bg-surface-container-lowest`, `text-copper-accent`, etc. CSS: `var(--cd-primary)`, `var(--cd-on-surface)`, etc.
- Operational states keep fixed meaning: open `#8A5A00`, balanced `#1D7A4E`, unbalanced `#BA1A1A` (`status-open`, `status-balanced`, `status-unbalanced`).
- Legacy names (`oven-black`, `verdigris`, `verdigris-lift`, `copper`, `flour`, `ledger`, `rule`, `dark-*`) still exist as static aliases of this palette so older components keep working. **Do not use them in new code**, and migrate them when you touch a component. Mapping: `oven-black`→`on-surface`, `verdigris`→`primary`, `verdigris-lift`→`primary-container`, `copper`→`tertiary`, `flour`→`background`, `ledger`→`surface-container-low`, `rule`→`outline-variant`.
- Do not hard-code hex values in components. Meet WCAG AA contrast; never convey state by colour alone.

## Typography

| Family                      | Tailwind              | Use                                                        |
| --------------------------- | --------------------- | ---------------------------------------------------------- |
| Space Grotesk (500/600/700) | `font-display`        | Display and section headings. `h1`–`h3` use it by default. |
| Geist (400/500/600/700)     | `font-sans` (default) | UI labels, form controls, body copy                        |
| Geist Mono (400/500)        | `font-mono`           | Shift codes, timestamps, ledger figures                    |

Fonts are self-hosted from `public/fonts` and declared in `src/styles/fonts.css`. All numeric metrics use `tabular-nums`.

| Token (`text-*`)                              | Family        | Size / line   | Weight | Tracking     |
| --------------------------------------------- | ------------- | ------------- | ------ | ------------ |
| `display-lg` (`display-lg-mobile` below `lg`) | Space Grotesk | 40/46 (30/36) | 700    | -0.75 (-0.5) |
| `headline-lg`                                 | Space Grotesk | 28/34         | 600    | -0.4         |
| `headline-md`                                 | Space Grotesk | 22/28         | 600    | -0.25        |
| `title-lg`                                    | Geist         | 18/24         | 600    | -0.1         |
| `title-md`                                    | Geist         | 15/20         | 600    | 0            |
| `body-lg`                                     | Geist         | 16/24         | 400    | 0            |
| `body-md`                                     | Geist         | 14/20         | 400    | 0            |
| `label-lg`                                    | Geist         | 14/20         | 600    | 0            |
| `label-md`                                    | Geist         | 12/16         | 500    | 0.1          |
| `label-sm`                                    | Geist         | 11/14         | 500    | 0.2          |
| `mono-sm`                                     | Geist Mono    | 12/16         | 500    | 0            |

## Layout and spacing

- Strict 4px/8px grid. Spacing tokens: `gutter-xs` 4, `gutter-sm` 8, `gutter-md` 16, `gutter-lg` 24, `gutter-xl` 32, `section` 48, `page-margin` 24 (e.g. `p-gutter-lg`, `gap-gutter-md`).
- Auth and split-screen views use a centred max-width grid (`max-w-6xl`), 2 columns from `lg:` and a single stacked column below.

## Elevation and shape

- Cards: `bg-surface-container-lowest` on the `surface` canvas, `border border-outline-variant`, and a subtle warm shadow (`shadow-sm`) only on primary interactive cards.
- Radii: `rounded-sm` 6, `rounded-md` 12 (inputs, buttons), `rounded-lg` 16, `rounded-xl` 24 (outer cards, brand containers), `rounded-full`.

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

## Voice and content

Direct, operational and reassuring. Sentence case for headings and labels; verb-led actions (`Sign in to Cadence`, `Reset password`); concise helper text that keeps people focused on starting their shift.

## Components

Reuse before building. Brand and auth building blocks live in `packages/ui`:

- `Logo` (`@repo/ui/component/Logo`): **the only way to render the Cadence logo.** Never inline the mark or wordmark, never re-create it from text. Light/dark/tagline variants; logo SVGs have transparent backgrounds so they sit on any surface.
- `AuthSplitLayout`: split hero + elevated card page used by sign in and registration.
- `AuthField`: labelled input with leading icon, trailing control and inline error.
- `AuthSubmitButton`: primary full-width action with loading spinner.
- `AuthNotice`: inline error/success/info banner.

Patterns (match when building new components):

- **Primary button:** `bg-primary text-on-primary text-label-lg rounded-md px-gutter-lg py-gutter-md`, hover `bg-primary-container`, `active:scale-[0.99]`, focus ring `ring-primary` with offset, disabled `opacity-60`.
- **Text input:** visible label above (`text-label-md`), `rounded-md border-outline-variant bg-surface-container-lowest`, leading icon in `on-surface-variant` turning `primary` on focus, focus `border-primary ring-2 ring-primary/20`, error `border-error` with message in `text-error`.
- **Card:** `bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg sm:p-gutter-xl`; headings in `font-display`, with a 48×4px `copper-accent` underline for page titles.
- **Feedback banner:** `rounded-md`, tone from `error-container`, `sage-tint`/`sage-ink`, or `secondary-container`.

### Workspace overview (dashboard) patterns

The department overview (`apps/app/src/features/staff-workspace/live/WorkspaceOverview.tsx`, styles in `overview.css`) is exception-first: what needs the person comes before figures and history.

- **Hero:** mono kicker (date · department · branch), `display-lg` greeting with the copper underline, one primary action and at most one quiet action on the right.
- **KPI strip:** one `rounded-xl` bordered row of 3–4 tiles. Label `label-md` with a `primary` icon, value in Space Grotesk 28/34 `tabular-nums`, context line in Geist Mono. Every figure comes from permitted records; show `Unavailable` rather than a guess.
- **Needs your attention:** stacked `rounded-lg` rows on `surface-container-low`. Rows that need a decision use `tertiary-container` with a `tertiary` icon; informational rows use `secondary-container` icons. When the list is empty, show a `sage-tint` all-clear.
- **Status chips:** pill with a 6px dot plus text (never colour alone): `sage-tint`/`sage-ink` = posted/approved, `tertiary-container` = pending, `surface-container` = reversed/rejected.
- **Activity feed:** rows with a mono timestamp, title + truncated detail, a status chip and a right-aligned mono amount.
- **Sidebar groups:** links are grouped under uppercase captions (Operations, Directory, You), and each destination has its own icon.
- **Detail panel (drawer / sheet):** record details open in a right-hand `520px` drawer on `>= 800px` and a full-screen sheet below `800px` (`surface-container-lowest` with `outline-variant` hairline border), trapping keyboard focus, closing on `Escape`, and returning focus to the triggering row.
- **Filter bar:** status pill tabs (`secondary-container` active state with mono counts), search input, optional dropdown/date filters, and a right-aligned mono total count.

## Assets

- Logos: `packages/ui/src/assets/`. Wordmark text is outlined in Space Grotesk so it renders identically inside `<img>`.
- Auth hero artwork: `packages/ui/src/assets/auth-hero.webp`.
