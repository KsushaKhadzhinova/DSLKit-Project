# DSLKit design tokens and rules

All values live in `site/css/variables.css`. Other style sheets use tokens only. The check `npm run design:check` (also part of `npm test`) lists every deviation; the audit of the real pages is `testing-course/full/design-audit.py`.

## Rules

| Rule | Value |
|------|-------|
| Columns code : canvas | 1 : 1.618 (`--columns-golden`) |
| Type scale (base 16 px, ratio 1.272) | 13, 16, 20, 26, 33, 42 px (`--step--1` to `--step-4`); `--text-small` 14 px; `--display-1/2` step down one step on a phone |
| Line height | 1.618 for text (`--line-body`), 1.272 for headings (`--line-heading`) |
| Spacing (Fibonacci x 4 px) | 4, 8, 12, 20, 32, 52 px (`--space-1` to `--space-6`) |
| Radii | 5, 8, 13 px (`--radius-small/medium/large`) |
| Control height | 34 px mouse, 44 px touch and phones, 55 px landing page (`--control-height*`) |
| Colour shares | 60 % background, 30 % surface, 10 % action colour |
| Action colour | blue: `#2563eb` (light), `#8bb0ff` with dark text (dark) |
| Fonts | Inter (interface), JetBrains Mono (code); self-hosted in `site/fonts`, SIL OFL licences next to them |
| Buttons | four kinds: secondary (`.button`), `--primary`, `--ghost`, `--danger`; two densities: 34 px and `--hero` 55 px |

## Decisions

- **Action colour is blue.** White on green `#16a34a` is 3.30:1 (fails 4.5:1); white on blue `#2563eb` is 5.2:1. Green stays for status text only (`#15803d`, 5.0:1). In the dark theme the action colour is light (`#8bb0ff`, 6.8:1 against the background) with dark text (8.9:1), because `#2563eb` on `#1e1e2e` is 3.17:1.
- **Fixed pairs:** warning `#d97706` on white 3.19 is now `#b45309`; muted `#6b7285` on `#e8efff` 4.17 is now `#566074`; error on dark `#dc2626` 3.40 is now `#f38ba8`.
- **Code pane follows the theme:** light `#eef1f8` with `#1c1f2e`, dark `#11111b` with `#cdd6f4`.
- **Root size is 16 px** (no fluid root), so rem values are the design pixels divided by 16.
- `button--run` is only the script hook of the Run button and looks like primary. One primary button per screen; the landing page has one in the first screen.

## Exceptions (accessibility beats proportion)

| Exception | Why |
|-----------|-----|
| Controls are 44 px on touch devices and below 768 px | WCAG 2.5.8 and the touch rule |
| Text never below 14 px; 13 px (`--text-label`) only for secondary labels | readability |
| Hairline borders, outlines and icons (1 to 3 px) | exempt by rule |
| `phone.css` diagram text `font-size` (11 px, scaled by canvas zoom) | text inside the drawing follows the zoom, not the type scale |
| `header.css` burger bars `top` (6 px) | icon geometry |
| Diagram text inside the canvas (about 11 to 12 px) | it is the drawing, not interface text |
| Bottom bar of the phone editor (71 px), file tree rows (45 px), multi-line docs links | icon with label, or wrapped text |
| Hero picture on the landing page keeps a dark code window | it is an illustration of the editor |

The list in code is `EXCEPTIONS` in `tools/design-check.js`; a test fails when an entry is no longer needed.

The check also fails on a `var(--name)` without a fallback whose token no sheet defines (the declaration is dropped, for example a radius of 0). Tokens set from script (`--canvas-width`, `--canvas-zoom`) are listed in `RUNTIME_TOKENS`.

## Motion

Motion tokens live in `variables.css`: `--duration-fast` (150 ms), `--duration-base` (200 ms), `--duration-slow` (300 ms), `--ease-standard`, `--ease-decelerate`, `--ease-accelerate`, `--reveal-distance`. The rules are in `site/css/motion.css`: only `transform`, `opacity` and colours change; sections appear on scroll through `animation-timeline: view()` with no JS; no glow, pulse or gradient text. Under `prefers-reduced-motion: reduce` the animations are off.

## Contrast and focus checks

`tests/site/theme-contrast.test.js` reads the colours from `variables.css` and checks the text/background pairs of the light and dark themes against WCAG AA (4.5:1 for text, 3:1 for borders and the accent). The same test statically checks that the sticky header does not cover focus (`scroll-padding-top` exceeds the header height) and that the skip link and dialogs sit above the panels by `z-index`. No violations were found.

## Not done

Mockup SVGs under `site/design` and `tools/build-design-gallery.js` still use the old palette. The separate `course-project` and `part-2` apps have their own CSS.
