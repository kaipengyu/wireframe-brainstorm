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

  it("rewrites to absolute origin/theme when origin provided", () => {
    const html = `<link href="styles.css"><img src="static/x.svg"><img src="images/banner.webp">`;
    const out = rewriteThemeUrls(html, "http://localhost:3847");
    assert.match(out, /href="http:\/\/localhost:3847\/theme\/styles\.css"/);
    assert.match(out, /src="http:\/\/localhost:3847\/theme\/static\/x\.svg"/);
    assert.match(out, /src="http:\/\/localhost:3847\/theme\/images\/banner\.webp"/);
  });

  it("upgrades /theme/ paths to absolute when origin provided", () => {
    const html = `<link href="/theme/styles.css"><img src="/theme/static/x.svg">`;
    const out = rewriteThemeUrls(html, "http://localhost:3847/");
    assert.match(out, /href="http:\/\/localhost:3847\/theme\/styles\.css"/);
    assert.match(out, /src="http:\/\/localhost:3847\/theme\/static\/x\.svg"/);
  });

  it("leaves CDN URLs alone", () => {
    const html = `<link href="https://cdn.jsdelivr.net/npm/@uswds/uswds@3.8.2/dist/js/uswds-init.min.js">`;
    assert.equal(rewriteThemeUrls(html), html);
    assert.equal(rewriteThemeUrls(html, "http://localhost:3847"), html);
  });

  it("is idempotent without origin", () => {
    const html = `<link href="styles.css"><img src="static/x.svg">`;
    const once = rewriteThemeUrls(html);
    assert.equal(rewriteThemeUrls(once), once);
  });

  it("is idempotent with origin", () => {
    const html = `<link href="styles.css"><img src="static/x.svg">`;
    const once = rewriteThemeUrls(html, "http://localhost:3847");
    assert.equal(rewriteThemeUrls(once, "http://localhost:3847"), once);
  });
});
