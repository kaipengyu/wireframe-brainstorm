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
