"use strict";

const assert = require("node:assert/strict");

module.exports = {
  name: "app-language",
  requiresBrowser: true,
  async run(ctx) {
    const context = await ctx.browser.newContext({
      locale: "es-MX", viewport: {width: 390, height: 844}, reducedMotion: "reduce"
    });
    try {
      const origin = new URL(ctx.baseURL).origin;
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.endsWith("/js/config.js")) {
          return route.fulfill({contentType: "application/javascript", body: "window.WETALK_CONFIG = {};"});
        }
        return route.continue();
      });
      await context.addInitScript(() => {
        Object.defineProperty(window, "SpeechRecognition", {value: undefined});
        Object.defineProperty(window, "webkitSpeechRecognition", {value: undefined});
      });
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      await page.goto(new URL("signup.html", ctx.baseURL).href);
      await page.fill("#email", "language@example.test");
      await page.fill("#username", "language");
      await page.fill("#password", "Preview-only-123");
      await page.click("#createBtn");
      await page.waitForURL("**/app.html");
      const locale = () => page.locator("html").getAttribute("lang");
      assert.equal(await locale(), "es");
      await page.getByRole("button", {name: "Abrir ajustes"}).click();
      assert.equal(await page.getByLabel("Idioma de la aplicación").inputValue(), "system");
      await page.selectOption("#appLanguage", "zh-Hans");
      assert.equal(await page.textContent("#settingsTitle"), "设置");
      await page.getByRole("button", {name: "完成", exact: true}).click();
      await page.reload();
      assert.equal(await locale(), "zh-Hans");
      assert.equal(await page.textContent("#view-home h1"), "我的练习台");

      await page.setViewportSize({width: 1280, height: 800});
      await page.click('[data-mode="impromptu"]');
      await page.click("#langTrigger");
      await page.getByRole("button", {name: /法语/}).click();
      await page.click("#btnSpin");
      await page.click("#btnBegin");
      const prompt = await page.textContent("#practicePrompt");
      await page.click("#btnStartPrep");
      await page.click("#btnStartSpeaking");
      await page.fill("#transcriptManual", "Your practice desk");
      await page.click("#btnSettings");
      await page.selectOption("#appLanguage", "system");
      await page.getByRole("button", {name: "Listo"}).click();
      assert.equal(await locale(), "es");
      assert.equal(await page.textContent("#timerPhase"), "Respuesta");
      assert.equal(await page.textContent("#practicePrompt"), prompt);
      assert.equal(await page.inputValue("#transcriptManual"), "Your practice desk");
      await page.click("#btnFinish");
      assert.equal(await page.textContent("#view-results h1"), "Resultados");
      assert.equal(await page.textContent("#resultsTranscript"), "Your practice desk");
      const result = await page.evaluate(() => WetalkV2.getHistory()[0]);
      assert.equal(result.lang, "fr");
      assert.equal(result.title, prompt);

      // Follow a device change only while the automatic option is selected.
      await page.evaluate(() => {
        Object.defineProperty(navigator, "languages", {value: ["it-IT", "zh-CN"], configurable: true});
        dispatchEvent(new Event("languagechange"));
      });
      assert.equal(await locale(), "zh-Hans");
      await page.click("#btnSettings");
      await page.selectOption("#appLanguage", "en");
      await page.evaluate(() => dispatchEvent(new Event("languagechange")));
      assert.equal(await locale(), "en");
      await page.getByRole("button", {name: "Done"}).click();
      assert.equal(await page.textContent("#resultsTranscript"), "Your practice desk");
      const otherTab = await context.newPage();
      await otherTab.goto(new URL("app.html", ctx.baseURL).href);
      await otherTab.click("#v2MobileMenu");
      await otherTab.selectOption("#appLanguage", "es");
      await page.waitForFunction(() => document.documentElement.lang === "es");
      assert.equal(await page.textContent("#resultsTranscript"), "Your practice desk");
      // Unknown saved preferences fall back to the first supported device locale.
      await otherTab.evaluate(() => localStorage.setItem("wetalk.v2.uiLanguage", "unknown"));
      await page.waitForFunction(() => document.documentElement.lang === "zh-Hans");
      assert.equal(await page.inputValue("#appLanguage"), "system");
      ctx.pass("device locale, persistent override, cross-tab sync and switching during practice");
    } catch (error) {
      ctx.fail("workspace language preference", error.stack || error.message);
    } finally {
      await context.close();
    }
  }
};
