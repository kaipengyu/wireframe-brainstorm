# USWDS 3.x quick reference

## Page skeleton
- `<body>` wraps everything; order: usa-banner → header → main → footer → usa-identifier.
- Layout containers: `usa-section`, `grid-container`, `grid-row`, `grid-col-{n}` / `desktop:grid-col-{n}`.
- Fonts ship with USWDS: Source Sans 3 (body), Merriweather (serif accent).

## Color tokens (use verbatim)
- Primary `#005ea2` (buttons, links, header band)
- Primary-dark `#00405a` (hover)
- Base `#71767a`, base-dark `#3d4551`, base-darkest `#1b1b1b`
- Base-lightest `#f0f0f0` (surfaces), white `#ffffff`
- Accent-warm `#fa9441`, accent-cool `#00bde3`
- Error `#d54309`, warning `#ffbe2e`, success `#00a91c`, info `#00bde3`

## Components (class + when to use)
- `usa-banner` — official gov site banner; ALWAYS at top of page.
- `usa-header` `usa-header--basic` — simple site header + top nav.
- `usa-header--extended` — mega-menu header with secondary nav row.
- `usa-nav` / `usa-nav__primary` — primary nav inside header.
- `usa-sidenav` — vertical sub-navigation in a sidebar.
- `usa-hero` — full-bleed intro band with heading + CTA.
- `usa-card` / `usa-card__container` / `__header` / `__body` / `__footer` — content card.
- `usa-alert` `usa-alert--info|--warning|--error|--success` — inline status.
- `usa-button` — primary CTA. Modifiers: `--secondary`, `--outline`, `--accent-cool`, `--big`, `--unstyled`.
- `usa-form` — form wrapper. Inside: `usa-label`, `usa-input`, `usa-textarea`, `usa-select`, `usa-checkbox`, `usa-radio`.
- `usa-table` `usa-table--borderless` `usa-table--striped` — data table.
- `usa-accordion` — collapsible sections.
- `usa-modal` — dialog (requires uswds.js init).
- `usa-breadcrumb` — hierarchy trail.
- `usa-footer` `usa-footer--big|--medium|--slim` — site footer.
- `usa-identifier` — agency identity block; ALWAYS at bottom of page.
- `usa-search` — search box (small/medium/big).
- `usa-tag` — inline label/badge.
- `usa-process-list` — numbered vertical steps.
- `usa-step-indicator` — horizontal progress steps for wizards.
- `usa-summary-box` — highlighted callout block.
- `usa-collection` — list of items (news, resources).
- `usa-icon-list` — bulleted list with icons.

## Do / Don't
- Do use class names verbatim; no custom class names for the primitives above.
- Do include `usa-banner` at top and `usa-identifier` at bottom of every page.
- Do use USWDS color tokens; do not invent hexes.
- Don't add custom fonts, custom CSS frameworks, or ad-hoc utility classes.
- Don't rely on JS beyond the USWDS bundle for interactive components.
