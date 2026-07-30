# NCBI theme preview for Built wireframes

Date: 2026-07-29  
Status: approved  
Extends: `2026-07-26-uswds-wireframe-scope-design.md`  
Source theme: `/Users/37730/Documents/ncbi-blast-standard`

## Goal

Built iframe preview must look like NCBI Design System pages (USWDS + NCBI theme), not bare browser HTML. User can still copy / open HTML. No zip download in this pass.

## Problem

Current Build output looks unstyled / half-fake: thin cheatsheet → model invents shallow markup; stock USWDS CDN + `srcdoc` → fonts/chrome fail to match NCBI; knowledge base has no `ncbi-*` / BLAST component recipes.

## Product decisions

| Decision | Choice |
|----------|--------|
| Theme CSS | Vendor NCBI `styles.css` + `custom.css` + `static/` (+ hero `images/banner.webp` if needed) into this repo; serve as static files |
| Build stylesheet | Relative links like BLAST pages: `styles.css`, `custom.css` — **not** stock USWDS CSS CDN |
| USWDS JS | Keep CDN `uswds-init` + `uswds.min.js` (same as BLAST `homepage.html`) |
| Knowledge base | Rewrite `lib/uswds-patterns.md` (or add NCBI section) from BLAST HTML: header, hero, footer, cards, alerts, forms — **full nested markup recipes**, NCBI color tokens |
| Chrome ownership | Model emits full page using recipes (no server header/footer wrap this pass) |
| Preview | Iframe must resolve theme assets (same-origin `/theme/...` rewrite **or** `<base href>` pointing at served theme). Fix current unstyled preview. |
| Download zip | **Out of scope** |
| Copy HTML / Open tab | Keep. Open-tab may need same asset base strategy as iframe so CSS loads. |
| Q&A thumbnails | Unchanged (polished grayscale) |

## Theme pack layout

```
public/theme/
  styles.css      # from ncbi-blast-standard
  custom.css
  static/         # fonts, img (logos, sprite)
  images/         # banner.webp (+ card icons if recipes need them)
```

Build HTML head (required verbatim, parallel to BLAST):

```html
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"></script>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="custom.css" />
```

Bottom of body: USWDS JS CDN as in BLAST pages.

## Preview loading strategy

`srcdoc` cannot load relative `styles.css`. Options (pick one in impl):

1. **Preferred:** Store built HTML with relative paths (zip-ready later). For iframe, rewrite `href="styles.css"` / `custom.css` / `static/` / `images/` → `/theme/...` before `srcdoc` (or set iframe `src` to a blob/`srcdoc` with injected `<base href="/theme/">`).
2. Alternate: `GET /api/preview/:sessionId` returns HTML with correct absolute theme URLs; iframe `src` that URL.

Copy HTML keeps relative paths (matches BLAST deploy layout). Open-in-new-tab: use rewritten absolute `/theme/` URLs or open preview route so CSS loads.

## Knowledge base content

Extract recipes from `ncbi-blast-standard`:

- Tokens from `custom.css` `:root` (`--ncbi-primary: #0071bc`, etc.)
- `includes/header.html` → `ncbi-header` + logo path
- `includes/hero.html` → `ncbi-hero` structure
- `includes/footer.html` → `ncbi-footer`
- `homepage.html` cards → `blast-program-card` / `--secondary`
- Standard USWDS nested pieces still used: `usa-alert`, `usa-button`, `usa-label`, `usa-textarea`, `usa-link`

Do/don’t:

- Do use recipes’ class trees verbatim.
- Don’t invent a text-only gov banner or bare `<textarea>` without `usa-textarea`.
- Don’t link stock `@uswds/uswds` CSS CDN for Build.

Inject updated cheatsheet into Q&A + Build prompts (`lib/openai-turn.js`, `lib/build.js`).

## Build prompt / validation changes

- Require NCBI theme link tags above (not USWDS CSS CDN).
- Require presence of `ncbi-header` and `ncbi-footer` in body (hero/cards when page type needs them).
- Validate theme CSS referenced; reject stock-only USWDS CSS CDN as sole stylesheet.
- Size cap: keep ~80KB on HTML string unless builds start failing; theme CSS not inlined.

## Tests

- Theme files exist under `public/theme/` (or chosen path).
- Cheatsheet includes NCBI tokens + at least one recipe each for header, hero, footer, card.
- `BUILD_PROMPT` references `styles.css` / `custom.css` and NCBI classes.
- `runBuild` accepts HTML with theme links; rejects HTML with neither theme CSS nor valid structure.
- Optional: client rewrite helper unit-tested if extracted.

## Out of scope

- Zip download of html + CSS + static
- Server-side forced chrome wrap
- Full header login/search panel interactivity
- Changing Q&A thumbnail fidelity to full NCBI
- Fetching live NCBI Artifactory package (use copied compiled assets)

## Success criteria

1. After Build, iframe preview shows NCBI header (logo/chrome), styled hero/forms/buttons, footer — recognizable vs BLAST homepage.
2. Copy HTML still works; Open in tab shows styled page (theme assets load).
3. No zip UI.
