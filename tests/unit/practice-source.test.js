"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const code = readFileSync(require.resolve("../../js/practice-source.js"), "utf8");

function visit(url, storage = new Map(), user = null) {
  const claims = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: user && { user } } }) },
    rpc: async (_, args) => claims.push(args)
  };
  const window = {
    location: new URL(url, "https://example.org/wetalk/"),
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    WetalkAuth: { isPreviewMode: () => false, getClient: () => client }
  };
  vm.runInNewContext(code, { window, URL, URLSearchParams });
  return { source: window.WetalkPracticeSource, claims };
}

test("tags survive entry, protected-page next, and confirmation navigation", () => {
  const entry = visit("?src=student_group").source;
  assert.equal(entry.link("signup.html"), "signup.html?src=student_group");
  assert.equal(entry.link("signin.html?confirmed=1"), "signin.html?confirmed=1&src=student_group");
  assert.equal(visit("signin.html?next=app.html%3Fsrc%3Dsocial").source.link("signup.html"), "signup.html?src=social");
  assert.equal(entry.link("https://example.net/"), "https://example.net/");
  assert.equal(visit("?src=other").source.link("app.html"), "app.html");
});

test("each signed-in account keeps its first label and an anonymous tag cannot leak", async () => {
  const storage = new Map();
  async function connect(url, user) {
    const page = visit(url, storage, user);
    page.source.connect();
    await new Promise(resolve => setImmediate(resolve));
    return page;
  }
  await connect("?src=social", null);
  assert.equal(storage.size, 0);
  await connect("?src=social", { id: "a" });
  const repeat = await connect("?src=student_group", { id: "a" });
  assert.equal(repeat.claims[0].link_source, "social");
  const other = await connect("app.html", { id: "b" });
  assert.equal(other.source.forAccount("b"), null);
  const signup = await connect("?src=student_group", { id: "c", user_metadata: { wetalk_first_source: "social" } });
  assert.equal(signup.source.forAccount("c"), "social");
});
