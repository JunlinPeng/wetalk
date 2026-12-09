/* A short spoken baseline becomes a one-minute exercise on the following day. */
"use strict";

const assert = require("node:assert/strict");

module.exports = {
  name: "daily-speech",
  requiresBrowser: true,
  async run(ctx) {
    const context = await ctx.browser.newContext({ reducedMotion: "reduce" });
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
      await context.addInitScript(() => {
        class Recognition {
          start() {
            window.recognitionLocale = this.lang;
            const answer = [{ transcript: "我觉得学校应该晚一点开始上课。" }];
            answer.isFinal = true;
            this.onresult({ resultIndex: 0, results: [answer] });
          }
          stop() {}
        }
        Object.defineProperty(window, "SpeechRecognition", { value: Recognition });
      });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(new URL("signup.html", ctx.baseURL).href);
      await page.fill("#email", "speech@example.test");
      await page.fill("#username", "speech");
      await page.fill("#password", "Preview-only-123");
      await page.click("#createBtn");
      await page.waitForURL("**/app.html");
      await page.clock.install({ time: new Date(2026, 11, 9, 12) });

      await page.click('[data-mode="impromptu"]');
      await page.click("#langTrigger");
      await page.locator("#langMenu button").filter({ hasText: "Chinese" }).click();
      await page.click("#catTrigger");
      await page.locator("#catMenu button").filter({ hasText: "All Topics" }).click();
      await page.click("#btnSpin");
      await page.click("#btnBegin");
      await page.click("#btnStartPrep");
      await page.click("#btnStartSpeaking");
      assert.equal(await page.evaluate(() => window.recognitionLocale), "zh-CN");
      await page.clock.fastForward(40000);
      await page.click("#btnFinish");
      const baseline = await page.evaluate(() => window.WetalkV2.getHistory()[0]);
      assert.equal(baseline.dailyPlan.assignment.speakSec, 180);
      assert.equal(baseline.inputMethod, "speech");
      assert.equal(baseline.finishedEarly, true);
      assert.ok(baseline.stats.duration >= 40 && baseline.stats.duration < 45);
      assert.match(baseline.dailyPlan.assessment.evidence, /晚一点/);

      await page.clock.setSystemTime(new Date(2026, 11, 10, 12));
      await page.click("#btnHome");
      await page.click('[data-mode="impromptu"]');
      assert.match(await page.innerText("#dailySection-impromptu"), /Build a longer answer/);
      await page.click("#btnSpin");
      await page.click("#btnBegin");
      assert.match(await page.innerText("#practiceGoal"), /relevant detail/);
      await page.click("#btnStartPrep");
      await page.click("#btnStartSpeaking");
      assert.equal(await page.textContent("#timerTime"), "1:00");
      ctx.pass("short spoken Chinese baseline prescribes and starts a one-minute drill");
    } catch (err) {
      ctx.fail("daily spoken duration journey", err.stack || err.message);
    } finally {
      await context.close();
    }
  }
};
