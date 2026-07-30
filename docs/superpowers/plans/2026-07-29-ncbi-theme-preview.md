# NCBI Theme Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Built wireframe preview loads NCBI theme CSS/assets and model HTML uses real NCBI/USWDS component recipes so the iframe looks like BLAST pages.

**Architecture:** Vendor NCBI `styles.css` + `custom.css` + `static/` (+ banner image) under `public/theme/`. Rewrite Build prompt + cheatsheet to require relative theme links and nested markup recipes from BLAST HTML. Client rewrites relative asset URLs to `/theme/...` for iframe `srcdoc` and Open-in-tab; Copy HTML keeps relative paths.

**Tech Stack:** Node.js (`node:test`), vanilla ESM (`public/app.js`), NCBI compiled CSS from `ncbi-blast-standard`, USWDS JS CDN 3.8.2.

**Spec reference:** `docs/superpowers/specs/2026-07-29-ncbi-theme-preview-design.md`

**Source assets:** `/Users/37730/Documents/ncbi-blast-standard`

---

## File map

| File | Role |
|------|------|
| `public/theme/**` | Vendored NCBI theme (CSS, fonts, logos, sprite, banner) |
| `lib/uswds-patterns.md` | NCBI tokens + component markup recipes (prompt KB) |
| `lib/build.js` | Theme link constants, BUILD_PROMPT, HTML validation |
| `public/theme-urls.js` | `rewriteThemeUrls(html)` — shared by app + tests |
| `public/app.js` | Preview + open-tab use rewritten HTML; copy keeps raw |
| `tests/uswds-patterns.test.js` | Cheatsheet content + size budget |
| `tests/build.test.js` | Theme validation |
| `tests/theme-urls.test.js` | URL rewrite helper |

---

### Task 1: Vendor NCBI theme assets

**Files:**
- Create: `public/theme/styles.css`, `public/theme/custom.css`, `public/theme/static/**`, `public/theme/images/banner.webp` (+ card icons used in recipes)

- [ ] **Step 1: Copy theme files from BLAST project**

Run:

```bash
mkdir -p public/theme/images
cp /Users/37730/Documents/ncbi-blast-standard/styles.css public/theme/
cp /Users/37730/Documents/ncbi-blast-standard/custom.css public/theme/
cp -R /Users/37730/Documents/ncbi-blast-standard/static public/theme/
cp /Users/37730/Documents/ncbi-blast-standard/images/banner.webp public/theme/images/
cp /Users/37730/Documents/ncbi-blast-standard/images/nucleotide.svg \
   /Users/37730/Documents/ncbi-blast-standard/images/protein.svg \
   /Users/37730/Documents/ncbi-blast-standard/images/primer.svg \
   /Users/37730/Documents/ncbi-blast-standard/images/arrow.svg \
   public/theme/images/
```

- [ ] **Step 2: Verify theme pack present**

Run:

```bash
test -f public/theme/styles.css && test -f public/theme/custom.css \
  && test -f public/theme/static/img/ncbi-logos/nih-nlm-ncbi--white.svg \
  && test -f public/theme/static/img/sprite.svg \
  && test -f public/theme/images/banner.webp \
  && du -sh public/theme
```

Expected: all tests exit 0; `public/theme` roughly ~0.7–1MB.

- [ ] **Step 3: Smoke-serve one CSS file**

Run: `node -e "import('node:fs').then(fs=>console.log(fs.existsSync('public/theme/styles.css')))"`

Expected: `true`

- [ ] **Step 4: Commit**

```bash
git add public/theme
git commit -m "$(cat <<'EOF'
Add vendored NCBI theme assets for build preview.

EOF
)"
```

---

### Task 2: Theme URL rewrite helper

**Files:**
- Create: `public/theme-urls.js`
- Create: `tests/theme-urls.test.js`

- [ ] **Step 1: Write failing test**

Create `tests/theme-urls.test.js`:

```js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { rewriteThemeUrls } from "../public/theme-urls.js";

describe("rewriteThemeUrls", () => {
  it("rewrites stylesheet and asset paths to /theme/", () => {
    const html = `<!doctype html><html><head>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="custom.css" />
</head><body>
<img src="static/img/ncbi-logos/nih-nlm-ncbi--white.svg" />
<img src="images/banner.webp" />
<svg><use href="static/img/sprite.svg#search"></use></svg>
</body></html>`;
    const out = rewriteThemeUrls(html);
    assert.match(out, /href="\/theme\/styles\.css"/);
    assert.match(out, /href="\/theme\/custom\.css"/);
    assert.match(out, /src="\/theme\/static\/img\/ncbi-logos\/nih-nlm-ncbi--white\.svg"/);
    assert.match(out, /src="\/theme\/images\/banner\.webp"/);
    assert.match(out, /href="\/theme\/static\/img\/sprite\.svg#search"/);
  });

  it("leaves absolute and CDN URLs alone", () => {
    const html = `<link href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"><img src="/theme/styles.css">`;
    assert.equal(rewriteThemeUrls(html), html);
  });

  it("is idempotent", () => {
    const html = `<link href="styles.css"><img src="static/x.svg">`;
    const once = rewriteThemeUrls(html);
    assert.equal(rewriteThemeUrls(once), once);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `node --test tests/theme-urls.test.js`  
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `public/theme-urls.js`**

```js
const THEME_BASE = "/theme";

/** Relative BLAST asset paths → same-origin /theme/... for iframe/blob preview. */
export function rewriteThemeUrls(html) {
  if (typeof html !== "string" || !html) return html;

  let out = html;

  // href="styles.css" | href='custom.css' (not already /theme/ or http)
  out = out.replace(
    /\b(href|src)=(["'])(?!\/theme\/|https?:|data:|#)(styles\.css|custom\.css)\2/gi,
    `$1=$2${THEME_BASE}/$3$2`
  );

  // static/... and images/... under href/src (incl. svg <use href>)
  out = out.replace(
    /\b(href|src)=(["'])(?!\/theme\/|https?:|data:|#)((?:static|images)\/[^"']+)\2/gi,
    `$1=$2${THEME_BASE}/$3$2`
  );

  return out;
}
```

- [ ] **Step 4: Run test — expect pass**

Run: `node --test tests/theme-urls.test.js`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/theme-urls.js tests/theme-urls.test.js
git commit -m "$(cat <<'EOF'
Add theme URL rewriter for NCBI preview assets.

EOF
)"
```

---

### Task 3: Rewrite NCBI cheatsheet (knowledge base)

**Files:**
- Modify: `lib/uswds-patterns.md`
- Modify: `tests/uswds-patterns.test.js`

- [ ] **Step 1: Update failing tests for NCBI content**

Replace `tests/uswds-patterns.test.js`:

```js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHEATSHEET = fs.readFileSync(
  path.join(__dirname, "..", "lib", "uswds-patterns.md"),
  "utf8"
);

describe("uswds-patterns cheatsheet (NCBI)", () => {
  it("includes NCBI tokens and chrome classes", () => {
    for (const token of [
      "#0071bc",
      "ncbi-header",
      "ncbi-hero",
      "ncbi-footer",
      "blast-program-card",
      "usa-textarea",
      "usa-alert",
      "usa-button",
      "styles.css",
      "custom.css",
    ]) {
      assert.ok(CHEATSHEET.includes(token), `missing ${token}`);
    }
  });

  it("includes nested recipe markers for header/hero/footer/card", () => {
    assert.ok(CHEATSHEET.includes("ncbi-header__logo-image"));
    assert.ok(CHEATSHEET.includes("ncbi-hero__image-container"));
    assert.ok(CHEATSHEET.includes("ncbi-footer__container"));
    assert.ok(CHEATSHEET.includes("blast-program-card__name"));
  });

  it("stays under 14KB (prompt budget)", () => {
    assert.ok(CHEATSHEET.length < 14000, `size=${CHEATSHEET.length}`);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `node --test tests/uswds-patterns.test.js`  
Expected: FAIL (missing NCBI tokens).

- [ ] **Step 3: Replace `lib/uswds-patterns.md`**

Write this full file (condensed recipes from BLAST includes/homepage — keep under 14KB):

````md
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
```html
<section class="ncbi-hero" aria-labelledby="ncbi-hero-heading">
  <div class="ncbi-hero__image-container">
    <img class="ncbi-hero__image" alt="" src="images/banner.webp" />
    <div class="ncbi-hero__container">
      <div class="ncbi-hero__box">
        <h1 id="ncbi-hero-heading" class="ncbi-hero__heading ncbi-hero__heading--with-intro">Page title</h1>
        <div class="ncbi-hero__introduction ncbi-rich-text ncbi-darker-background">
          <p>Short intro.</p>
          <form>
            <label class="usa-label" for="quick-seq">Enter the sequence</label>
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
```html
<div class="blast-programs__grid">
  <a href="#" class="blast-program-card" aria-label="BLASTn description">
    <div class="blast-program-card__icon" aria-hidden="true">
      <img src="images/nucleotide.svg" alt="" height="34" />
    </div>
    <h3 class="blast-program-card__name">BLASTn</h3>
    <div class="blast-program-card__desc">Short description</div>
  </a>
</div>
<a href="#" class="blast-program-card blast-program-card--secondary">
  <h3 class="blast-program-card__name">Smart BLAST</h3>
  <div class="blast-program-card__desc">Secondary card</div>
</a>
```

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
- Don't invent a text-only "official website" banner instead of NCBI header.
- Don't use stock USWDS CSS CDN or invent hexes outside the token list.
- Don't add custom class names for these primitives.
````

- [ ] **Step 4: Run test — expect pass**

Run: `node --test tests/uswds-patterns.test.js`  
Expected: PASS. If size > 14000, trim secondary card prose / footer social — do not cut recipe class names.

- [ ] **Step 5: Commit**

```bash
git add lib/uswds-patterns.md tests/uswds-patterns.test.js
git commit -m "$(cat <<'EOF'
Ground cheatsheet in NCBI theme tokens and component recipes.

EOF
)"
```

---

### Task 4: Update Build prompt + validation

**Files:**
- Modify: `lib/build.js`
- Modify: `tests/build.test.js`

- [ ] **Step 1: Replace `tests/build.test.js` with NCBI expectations**

```js
import { describe, it, mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { runBuild, BUILD_PROMPT, THEME_HEAD_LINKS } from "../lib/build.js";

describe("BUILD_PROMPT", () => {
  it("includes NCBI theme links and chrome classes", () => {
    assert.ok(BUILD_PROMPT.includes("styles.css"));
    assert.ok(BUILD_PROMPT.includes("custom.css"));
    assert.ok(BUILD_PROMPT.includes("ncbi-header"));
    assert.ok(BUILD_PROMPT.includes("ncbi-footer"));
    assert.ok(BUILD_PROMPT.includes("ncbi-hero"));
    assert.match(BUILD_PROMPT, /Return ONLY JSON/i);
  });

  it("exposes THEME_HEAD_LINKS with styles + custom css", () => {
    assert.ok(THEME_HEAD_LINKS.some((l) => /styles\.css/.test(l)));
    assert.ok(THEME_HEAD_LINKS.some((l) => /custom\.css/.test(l)));
    assert.ok(THEME_HEAD_LINKS.some((l) => /uswds-init/.test(l)));
  });
});

describe("runBuild", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function fakeResponse(html) {
    return {
      ok: true,
      status: 200,
      async text() {
        return JSON.stringify({
          model: "gpt-4.1-mini",
          usage: {},
          choices: [{ message: { content: JSON.stringify({ html }) } }],
        });
      },
    };
  }

  const goodSession = {
    request: { text: "landing page", referenceUrl: null, referenceImage: null },
    messages: [],
    wireframes: [
      { id: "a", title: "Hero + cards", summary: "", html: "<div>a</div>" },
    ],
    selectedId: "a",
  };

  const goodHtml = `<!doctype html><html><head>
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"></script>
<link rel="stylesheet" href="styles.css" />
<link rel="stylesheet" href="custom.css" />
</head><body>
<header class="usa-header"><div class="ncbi-header">NCBI</div></header>
<main id="maincontent"></main>
<footer class="ncbi-footer">foot</footer>
<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds.min.js"></script>
</body></html>`;

  it("returns validated html on happy path", async () => {
    globalThis.fetch = mock.fn(async () => fakeResponse(goodHtml));
    const out = await runBuild({ apiKey: "sk-test", session: goodSession });
    assert.equal(out.html, goodHtml);
  });

  it("rejects html missing theme stylesheets", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse(
        `<!doctype html><html><head><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3/dist/css/uswds.min.css"></head><body><div class="ncbi-header"></div><div class="ncbi-footer"></div></body></html>`
      )
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /theme|styles\.css|custom\.css/i
    );
  });

  it("rejects html missing ncbi-header or ncbi-footer", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse(
        `<!doctype html><html><head><link rel="stylesheet" href="styles.css" /><link rel="stylesheet" href="custom.css" /></head><body><main></main></body></html>`
      )
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /ncbi-header|ncbi-footer/i
    );
  });

  it("rejects html not starting with doctype/html tag", async () => {
    globalThis.fetch = mock.fn(async () =>
      fakeResponse('<div class="ncbi-header">styles.css custom.css</div>')
    );
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /html document/i
    );
  });

  it("rejects html larger than 80KB", async () => {
    const big =
      '<!doctype html><html><head><link rel="stylesheet" href="styles.css" /><link rel="stylesheet" href="custom.css" /></head><body><div class="ncbi-header"></div><div class="ncbi-footer"></div>' +
      "x".repeat(90000) +
      "</body></html>";
    globalThis.fetch = mock.fn(async () => fakeResponse(big));
    await assert.rejects(
      () => runBuild({ apiKey: "sk-test", session: goodSession }),
      /too large/i
    );
  });

  it("throws when session has no selectedId", async () => {
    globalThis.fetch = mock.fn(async () => fakeResponse(goodHtml));
    await assert.rejects(
      () =>
        runBuild({
          apiKey: "sk-test",
          session: { ...goodSession, selectedId: null },
        }),
      /selected/i
    );
  });

  it("passes reference image on build call", async () => {
    let captured;
    globalThis.fetch = mock.fn(async (_, init) => {
      captured = JSON.parse(init.body);
      return fakeResponse(goodHtml);
    });
    await runBuild({
      apiKey: "sk-test",
      session: {
        ...goodSession,
        request: {
          text: "clone",
          referenceUrl: null,
          referenceImage: {
            mediaType: "image/png",
            dataUrl: "data:image/png;base64,AAAA",
          },
        },
      },
    });
    const userMsg = captured.messages.find((m) => m.role === "user");
    assert.ok(Array.isArray(userMsg.content));
    assert.ok(userMsg.content.some((p) => p.type === "image_url"));
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `node --test tests/build.test.js`  
Expected: FAIL (`THEME_HEAD_LINKS` / old CDN assertions).

- [ ] **Step 3: Update `lib/build.js`**

Replace `USWDS_CDN_LINKS` with:

```js
export const THEME_HEAD_LINKS = [
  '<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js"></script>',
  '<link rel="stylesheet" href="styles.css" />',
  '<link rel="stylesheet" href="custom.css" />',
];

export const THEME_BODY_SCRIPT =
  '<script src="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds.min.js"></script>';
```

Replace `BUILD_PROMPT`:

```js
export const BUILD_PROMPT = `You produce a single self-contained NCBI Design System HTML page (USWDS + NCBI theme) for the direction the user picked.

REQUIREMENTS:
- One complete HTML document, starting with <!doctype html>.
- Include EXACTLY these head lines (theme CSS must be relative styles.css + custom.css — NOT the stock USWDS CSS CDN):
${THEME_HEAD_LINKS.join("\n")}
- Before </body>, include: ${THEME_BODY_SCRIPT}
- No other external stylesheets. No stock @uswds/uswds CSS CDN.
- Custom CSS allowed only for minor spacing inside a single <style> block, max 40 lines.
- Use component recipes from the reference: always include ncbi-header and ncbi-footer; use ncbi-hero and blast-program-card when the page needs intro/search or card grids.
- Fill sections with realistic placeholder copy tied to the user's request.
- Asset paths must stay relative: styles.css, custom.css, static/..., images/...

Return ONLY JSON: {"html": "<!doctype html>..."}

NCBI / USWDS reference:
---
${CHEATSHEET}
---`;
```

Replace `validateHtml` checks:

```js
function validateHtml(html) {
  if (typeof html !== "string" || html.length === 0) {
    throw new Error("model returned empty html");
  }
  if (Buffer.byteLength(html, "utf8") > MAX_BYTES) {
    throw new Error("built html too large (>80KB)");
  }
  const head = html.trimStart().toLowerCase();
  if (!head.startsWith("<!doctype") && !head.startsWith("<html")) {
    throw new Error("model output is not an html document");
  }
  if (!/href=["']styles\.css["']/i.test(html) || !/href=["']custom\.css["']/i.test(html)) {
    throw new Error("built html missing theme stylesheets (styles.css / custom.css)");
  }
  if (!/ncbi-header/i.test(html) || !/ncbi-footer/i.test(html)) {
    throw new Error("built html missing ncbi-header or ncbi-footer");
  }
  return html;
}
```

Remove export of `USWDS_CDN_LINKS` (update any remaining imports).

- [ ] **Step 4: Run tests — expect pass**

Run: `node --test tests/build.test.js tests/uswds-patterns.test.js`  
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/build.js tests/build.test.js
git commit -m "$(cat <<'EOF'
Require NCBI theme CSS and chrome classes in Build output.

EOF
)"
```

---

### Task 5: Wire preview + open-tab to theme rewrite

**Files:**
- Modify: `public/app.js`
- Modify: `public/index.html` (iframe title optional)

- [ ] **Step 1: Import rewriter; use for preview / open-tab**

At top of `public/app.js`:

```js
import { rewriteThemeUrls } from "./theme-urls.js";
```

Replace `renderBuilt` body assignment:

```js
el.builtFrame.srcdoc = rewriteThemeUrls(state.built.html);
```

Replace `openBuiltInTab`:

```js
function openBuiltInTab() {
  if (!state?.built?.html) return;
  const html = rewriteThemeUrls(state.built.html);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
```

Leave `copyBuiltHtml` unchanged (raw relative paths).

Optional: iframe title → `Built NCBI wireframe` in `public/index.html`.

- [ ] **Step 2: Manual check**

1. `npm start` → Build a session.
2. Network: `/theme/styles.css`, `/theme/custom.css`, logo SVG → 200.
3. Preview: NCBI header/logo, styled controls, footer.
4. Copy HTML still has `href="styles.css"`.
5. Open in new tab still styled.

- [ ] **Step 3: Full suite**

Run: `npm test`  
Expected: all PASS.

- [ ] **Step 4: Commit**

```bash
git add public/app.js public/index.html
git commit -m "$(cat <<'EOF'
Rewrite built preview asset URLs to served NCBI theme.

EOF
)"
```

---

### Task 6: Light Q&A prompt alignment

**Files:**
- Modify: `lib/openai-turn.js`
- Modify: `tests/openai-turn.test.js` (only if assertions break)

- [ ] **Step 1: NCBI naming + primary token in thumbs**

In `lib/openai-turn.js`:
- `SYSTEM_PROMPT` / `QUESTION_ONLY_PROMPT`: "USWDS wireframe brainstormer" → "NCBI Design System (USWDS + NCBI theme) wireframe brainstormer"
- `THUMB_STYLE` header band `#005ea2` → `#0071bc`

- [ ] **Step 2: Run tests**

Run: `node --test tests/openai-turn.test.js`  
Expected: PASS (fix snapshots if they assert old strings).

- [ ] **Step 3: Commit**

```bash
git add lib/openai-turn.js tests/openai-turn.test.js
git commit -m "$(cat <<'EOF'
Align Q&A prompts with NCBI primary token and theme naming.

EOF
)"
```

---

## Spec coverage

| Spec item | Task |
|-----------|------|
| Vendor `public/theme/` | 1 |
| Relative theme CSS in Build | 4 |
| USWDS JS CDN 3.8.2 | 4 |
| Cheatsheet recipes | 3 |
| Preview `/theme/` rewrite | 2, 5 |
| Copy relative; Open tab styled | 5 |
| Validate theme + chrome | 4 |
| No zip | omitted on purpose |
| Q&A thumbs mostly unchanged | 6 light |

## Out of scope

- Zip download
- Server chrome wrap
- Full header login/search JS
