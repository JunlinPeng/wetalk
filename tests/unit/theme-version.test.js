/* Every page must request a fresh theme URL when the shared stylesheet changes. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

test("public pages reference the current astronomy stylesheet version", () => {
  const root = path.resolve(__dirname, "../..");
  const css = fs.readFileSync(path.join(root, "css/astronomy.css"), "utf8").replace(/\r\n/g, "\n");
  const version = createHash("sha256").update(css).digest("hex").slice(0, 12);
  const href = "css/astronomy.css?v=" + version;
  for (const name of fs.readdirSync(root).filter(name => name.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(root, name), "utf8");
    const links = Array.from(html.matchAll(/<link\b[^>]*\bhref="(css\/astronomy\.css[^"]*)"/gi), match => match[1]);
    assert.deepEqual(links, [href], name + " should load " + href);
  }
});
