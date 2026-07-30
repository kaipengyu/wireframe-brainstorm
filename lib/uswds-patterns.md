# NCBI Design System (USWDS + NCBI theme) — Build reference

## Required head / assets
```html
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"></script>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="custom.css" />
```
End of body:
```html
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds.min.js"></script>
```
Do NOT link stock `@uswds/uswds` CSS CDN. Paths `styles.css`, `custom.css`, `static/...`, `images/...` are relative.

## Color tokens (NCBI)
- Primary `#0071bc` (buttons, links, header band)
- Primary-dark `#205493`, primary-darker `#112e51`
- Primary-lighter `#d9e8f6`
- Text `#1b1b1b`, gray `#5b616b`
- Base-lightest `#f0f0f0`, white `#fff`
- Focus `#2491ff`, error `#cd2026`, success `#2e8540`

## Page skeleton
Order: skipnav → overlay → **ncbi header** → (optional **ncbi-hero**) → `<main id="maincontent">` → **ncbi-footer**.
Layout: `grid-container`, `grid-row`, `grid-col-*` / `desktop:grid-col-*`, `usa-section`.

## RECIPE: Header (required — use this structure)
```html
<a class="usa-skipnav" href="#maincontent">Skip to main page content</a>
<div class="usa-overlay"></div>
<header class="usa-header usa-header--extended" role="banner">
  <div class="ncbi-header">
    <div class="ncbi-header__container">
      <a class="ncbi-header__logo-container" href="#">
        <img alt="NCBI home page" class="ncbi-header__logo-image"
          src="static/img/ncbi-logos/nih-nlm-ncbi--white.svg" width="410" height="100" />
      </a>
      <button type="button" class="usa-menu-btn ncbi-header__hamburger-button" aria-label="Show menu">Menu</button>
      <div class="ncbi-header__desktop-buttons">
        <button type="button" class="usa-button usa-button--unstyled ncbi-header__desktop-button">Log in</button>
      </div>
    </div>
  </div>
  <nav aria-label="Primary navigation" class="usa-nav">
    <div class="usa-nav__inner">
      <ul class="usa-nav__primary usa-accordion">
        <li class="usa-nav__primary-item"><a href="#" class="usa-link ncbi-nav__link">Home</a></li>
        <li class="usa-nav__primary-item"><a href="#" class="usa-link ncbi-nav__link">Help</a></li>
      </ul>
    </div>
  </nav>
</header>
```

## RECIPE: Hero (use when page has search/intro band)
No photo / webp / banner images. Solid color fill only (primary-darker `#112e51` or similar token).
```html
<section class="ncbi-hero" aria-labelledby="ncbi-hero-heading">
  <div class="ncbi-hero__image-container" style="background-color:#112e51; min-height:20rem;">
    <div class="ncbi-hero__container">
      <div class="ncbi-hero__box">
        <h1 id="ncbi-hero-heading" class="ncbi-hero__heading ncbi-hero__heading--with-intro" style="color:#fff;">Page title</h1>
        <div class="ncbi-hero__introduction ncbi-rich-text ncbi-darker-background">
          <p style="color:#fff;">Short intro. (Light text on this dark surface — never dark gray/black.)</p>
          <form>
            <label class="usa-label" for="quick-seq" style="color:#fff;">Enter the sequence</label>
            <textarea class="usa-textarea" id="quick-seq" name="query" rows="3"></textarea>
            <button type="submit" class="usa-button">START</button>
            <a href="#" class="usa-link">Advanced Search</a>
          </form>
        </div>
      </div>
    </div>
  </div>
</section>
```

## RECIPE: Program cards (homepage-style grids)
Use gray placeholder icons only — never BLAST-specific SVGs (nucleotide/protein/primer).
```html
<div class="blast-programs__grid">
  <a href="#" class="blast-program-card" aria-label="Program description">
    <div class="blast-program-card__icon" aria-hidden="true">
      <img src="images/placeholder-icon.svg" alt="" height="34" width="34" />
    </div>
    <h3 class="blast-program-card__name">Program name</h3>
    <div class="blast-program-card__desc">Short description</div>
  </a>
</div>
<a href="#" class="blast-program-card blast-program-card--secondary">
  <h3 class="blast-program-card__name">Secondary program</h3>
  <div class="blast-program-card__desc">Secondary card</div>
</a>
```

## Contrast & alignment (critical)
- **Backgrounds: solid colors only.** No `<img>` / `background-image` / photos for hero or section fills. Use tokens (`#112e51`, `#0071bc`, `#f0f0f0`, `#fff`).
- Allowed images: NCBI logo SVG in header, `images/placeholder-icon.svg` for cards, sprite icons — nothing else.
- On `ncbi-darker-background` / dark hero boxes: use **light** text (`#fff`). Never dark/black body text on navy.
- Keep recipe class trees so header / hero / footer / card grids align with NCBI chrome.
- Prefer `grid-container` / `grid-row` / `grid-col-*` for main content alignment.

## RECIPE: Footer (required)
```html
<footer class="ncbi-footer ncbi-dark-background">
  <div class="grid-container ncbi-footer__container">
    <div class="grid-row ncbi-footer__main-content-container">
      <address class="ncbi-footer__address ncbi-footer__column">
        <p>National Library of Medicine<br />8600 Rockville Pike<br />Bethesda, MD 20894</p>
      </address>
      <ul class="usa-list usa-list--unstyled ncbi-footer__vertical-list ncbi-footer__column">
        <li class="ncbi-footer__vertical-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">Help</a></li>
        <li class="ncbi-footer__vertical-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">Accessibility</a></li>
      </ul>
    </div>
    <div class="grid-row grid-col-12">
      <ul class="ncbi-footer__bottom-links-list">
        <li class="ncbi-footer__bottom-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">NLM</a></li>
        <li class="ncbi-footer__bottom-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">NIH</a></li>
        <li class="ncbi-footer__bottom-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">HHS</a></li>
        <li class="ncbi-footer__bottom-list-item"><a href="#" class="usa-link usa-link--alt ncbi-footer__link">USA.gov</a></li>
      </ul>
    </div>
  </div>
</footer>
```

## Other USWDS pieces (nested classes required)
- Alert: `usa-alert usa-alert--info` → `usa-alert__body` → `usa-alert__text` (also `--warning|--error|--success`, `--slim`)
- Button: `usa-button`; modifiers `--outline`, `--unstyled`, `--secondary`
- Form: `usa-label` + `usa-input` / `usa-textarea` / `usa-select` / `usa-checkbox` / `usa-radio`
- Link: `usa-link` (never bare default blue-only styling as the only cue)
- Icons: `<svg class="usa-icon"><use href="static/img/sprite.svg#search"></use></svg>`

## Do / Don't
- Do copy recipes' class trees verbatim; swap text/links only.
- Do include `ncbi-header` and `ncbi-footer` on every built page.
- Do use `usa-textarea` / `usa-label` for forms — never bare `<textarea>` / unstyled inputs.
- Do use `images/placeholder-icon.svg` for card icons (not product-specific artwork).
- Do use **solid color** hero/section backgrounds (`background-color:#112e51`) — never photos or decorative hero images.
- Do keep light text on dark hero / `ncbi-darker-background` surfaces.
- Don't invent a text-only "official website" banner instead of NCBI header.
- Don't use stock USWDS CSS CDN or invent hexes outside the token list.
- Don't add custom class names for these primitives.
- Don't put dark body text on navy/dark backgrounds.- Don't use `<img class="ncbi-hero__image">` or any decorative background image.
