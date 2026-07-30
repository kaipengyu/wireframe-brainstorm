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
