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

describe("uswds-patterns cheatsheet", () => {
  it("mentions core USWDS components", () => {
    for (const token of [
      "usa-banner",
      "usa-header",
      "usa-hero",
      "usa-nav",
      "usa-card",
      "usa-alert",
      "usa-button",
      "usa-form",
      "usa-table",
      "usa-footer",
      "usa-identifier",
      "usa-sidenav",
    ]) {
      assert.ok(CHEATSHEET.includes(token), `missing ${token}`);
    }
  });

  it("names USWDS color tokens", () => {
    assert.ok(CHEATSHEET.includes("#005ea2"));
  });

  it("stays under 5KB (prompt budget)", () => {
    assert.ok(CHEATSHEET.length < 5000, `size=${CHEATSHEET.length}`);
  });
});
