/* Offline browser journeys for the shipped practice workspace. */
"use strict";

const assert = require("node:assert/strict");

const { isBrowserNoise } = require("../lib/harness");

async function signUp(page, baseURL, name) {
  await page.goto(new URL("signup.html", baseURL).href);
  await page.fill("#email", name + "@example.test");
  await page.fill("#username", name);
  await page.fill("#password", "Preview-only-123");
  await page.click("#createBtn");
  await page.waitForURL("**/app.html");
}

module.exports = {
  name: "preview-practice",
  requiresBrowser: true,
  async run(ctx) {
    for (const [mode, prefix, answers] of [
      ["impromptu", "", 1], ["interview", "Interview", 8], ["toefl", "Toefl", 4]
    ]) {
      const context = await ctx.browser.newContext({
        viewport: mode === "toefl" ? { width: 390, height: 844 } : { width: 1280, height: 800 }
      });
      try {
        const origin = new URL(ctx.baseURL).origin;
        await context.route("**/*", route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (url.pathname.endsWith("/js/config.js")) {
            return route.fulfill({ contentType: "application/javascript", body: "window.WETALK_CONFIG = {};" });
          }
          return route.continue();
        });
        await context.addInitScript(mode => {
          // An installed voice may fail after speak() returns.
          let readings = 0;
          Object.defineProperty(window, "speechSynthesis", { value: mode === "toefl" ? {
            getVoices: () => [], cancel() {}, speak(u) {
              const event = readings++ % 2 === 0 ? "onerror" : "onend";
              setTimeout(() => u[event](), 0);
            }
          } : undefined });
          Object.defineProperty(window, "SpeechRecognition", { value: mode === "impromptu" ? class {
            start() {
              const result = Object.assign([{ transcript: "My opening" }], { isFinal: true });
              this.onresult({ resultIndex: 0, results: [result] });
              setTimeout(() => this.onerror({ error: "not-allowed" }), 0);
            }
            stop() {}
          } : undefined });
          Object.defineProperty(window, "webkitSpeechRecognition", { value: undefined });
        }, mode);
        const page = await context.newPage();
        page.setDefaultTimeout(6500);
        const errors = [];
        page.on("pageerror", err => { if (!isBrowserNoise(err.message)) errors.push(err.message); });
        await signUp(page, ctx.baseURL, "speaker");
        if (mode === "interview") {
          await page.click('[data-mode="impromptu"]');
          await page.click("#btnSpin");
          await page.click("#btnNewWork");
          assert.equal(await page.locator("#btnSpin").isEnabled(), true, "leaving cancels the topic roll");
        }
        await page.click('[data-mode="' + mode + '"]');
        const begin = "#btn" + prefix + "Begin";
        assert.equal(await page.isVisible(begin), false, "Begin visible before generating a prompt");
        await page.click("#btn" + prefix + "Spin");
        await page.click(begin);
        if (mode === "impromptu") await page.click("#btnStartPrep");
        for (let i = 0; i < answers; i++) {
          if (mode !== "toefl" || i % 2 === 0) await page.click("#btnStartSpeaking");
          await page.waitForSelector("#transcriptManual");
          assert.equal(await page.isVisible("#btnStartSpeaking"), false, "Start still visible during answer");
          const manual = page.locator("#transcriptManual");
          await manual.waitFor();
          if (mode === "impromptu") assert.equal((await manual.inputValue()).trim(), "My opening");
          await manual.fill("My complete answer number " + i);
          await page.click("#btnFinish");
        }
        await page.waitForSelector("#view-results");
        assert.equal(await page.isVisible("#view-practice"), false);
        await page.click("#btnSave");
        await page.reload();
        await page.click(".history-item");
        const detail = await page.locator("#historyDetail").innerText();
        for (let i = 0; i < answers; i++) assert.ok(detail.includes("My complete answer number " + i));
        if (mode === "impromptu") {
          await page.click("#v2SignOut");
          await page.waitForURL("**/index.html");
          await signUp(page, ctx.baseURL, "seconduser");
          assert.equal(await page.locator(".history-item").count(), 0, "another account's work is visible");
          await page.click("#v2SignOut");
          await page.waitForURL("**/index.html");
          await page.goto(new URL("signin.html", ctx.baseURL).href);
          await page.fill("#email", "speaker@example.test");
          await page.fill("#password", "Preview-only-123");
          await page.click("#signinBtn");
          await page.click(".history-item");
          assert.ok((await page.innerText("#historyDetail")).includes("My complete answer number 0"));
          page.once("dialog", dialog => dialog.accept());
          await page.click("#btnClearHistory");
          assert.equal(await page.isVisible("#view-history"), false);
          assert.equal(await page.locator(".history-item").count(), 0);
        } else {
          await page.click("#btnHistoryDelete");
          assert.equal(await page.locator(".history-item").count(), 0);
        }
        assert.deepEqual(errors, []);
        ctx.pass(mode + " practice and history");
      } catch (err) {
        ctx.fail(mode + " practice and history", err.message);
      } finally {
        await context.close();
      }
    }
  }
};
