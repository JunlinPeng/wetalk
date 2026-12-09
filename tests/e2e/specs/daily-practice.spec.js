/* Verify the daily assignment through the same account, timers and history a student uses. */
"use strict";
const assert = require("node:assert/strict");
const { isBrowserNoise } = require("../lib/harness");

module.exports = {
  name: "daily-practice",
  requiresBrowser: true,
  async run(ctx) {
    const context = await ctx.browser.newContext({ viewport: { width: 390, height: 844 } });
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
        for (const prop of ["SpeechRecognition", "webkitSpeechRecognition", "speechSynthesis"]) {
          Object.defineProperty(window, prop, { value: undefined });
        }
      });
      const page = await context.newPage();
      page.setDefaultTimeout(9000);
      const errors = [];
      page.on("pageerror", e => { if (!isBrowserNoise(e.message)) errors.push(e.message); });
      await page.goto(new URL("signup.html", ctx.baseURL).href);
      await page.fill("#email", "daily@example.test");
      await page.fill("#username", "daily");
      await page.fill("#password", "Preview-only-123");
      await page.click("#createBtn");
      await page.waitForURL("**/app.html");
      await page.clock.install({ time: new Date(2026, 11, 9, 12) });

      async function openAndDraw(mode, prefix) {
        await page.click('[data-mode="' + mode + '"]');
        assert.equal(await page.isVisible("#dailySection-" + mode), true);
        await page.click("#btn" + prefix + "Spin");
        if (await page.locator("#dailySection-" + mode + " h2").textContent() === "Support one point") {
          await page.locator("#dailySection-" + mode + " .daily-resource").waitFor();
        }
        await page.click("#btn" + prefix + "Begin");
      }
      const sample = "I helped our team rehearse. For example, I asked each person to explain one slide. As a result we finished on time.";
      for (const [mode, prefix, questions] of [["impromptu", "", 1], ["interview", "Interview", 8], ["toefl", "Toefl", 4]]) {
        await openAndDraw(mode, prefix);
        if (mode === "impromptu") {
          await page.click("#btnStartPrep");
          assert.equal(await page.textContent("#timerTime"), "1:00");
          await page.clock.fastForward(60000);
          assert.equal(await page.textContent("#timerPhase"), "Speaking");
          assert.match(await page.textContent("#timerTime"), /^(3:00|2:59)$/);
        }
        for (let i = 0; i < questions; i++) {
          if (mode !== "impromptu") await page.click("#btnStartSpeaking");
          await page.fill("#transcriptManual", sample);
          await page.click("#btnFinish");
        }
        await page.waitForSelector("#dailyResult");
        assert.match(await page.innerText("#dailyResult"), /Next assignment/);
        const saved = await page.evaluate(mode => window.WetalkV2.getHistory().filter(r => r.mode === mode), mode);
        assert.equal(saved.length, 1);
        assert.equal(saved[0].dailyPlan.assignment.kind, "baseline");
        await page.click("#btnHome");
      }
      await page.reload();
      await page.click('.history-item');
      assert.equal(await page.isVisible("#dailyHistory"), true);
      await page.click("#btnHistoryBack");
      await page.click('[data-mode="toefl"]');
      assert.match(await page.innerText("#dailySection-toefl"), /complete/i);
      await page.click("#btnNewWork");
      let initialDrill;
      for (const day of [10, 11]) {
        await page.clock.setSystemTime(new Date(2026, 11, day, 12));
        await openAndDraw("toefl", "Toefl");
        assert.equal(await page.isVisible("#practiceGoal"), true);
        await page.click("#btnStartSpeaking");
        await page.fill("#transcriptManual", sample);
        await page.click("#btnFinish");
        await page.getByRole("button", { name: "I met this goal" }).click();
        const drill = await page.evaluate(() => window.WetalkV2.getHistory().find(r => r.dailyPlan.assignment.kind === "drill"));
        assert.equal(drill.mode, "toefl");
        assert.equal(drill.questions.length, 1);
        assert.equal(drill.dailyPlan.assessment.success, true);
        const assignment = drill.dailyPlan.assignment;
        if (initialDrill) {
          assert.equal(assignment.successes, 1);
          assert.equal(assignment.prepSec, initialDrill.prepSec);
          assert.equal(assignment.speakSec, initialDrill.speakSec);
        } else {
          initialDrill = assignment;
        }
        await page.click("#btnHome");
      }
      await page.clock.setSystemTime(new Date(2026, 11, 12, 12));
      await page.click('[data-mode="toefl"]');
      const level = await page.innerText("#dailySection-toefl");
      assert.match(level, /10 seconds to prepare/);
      assert.match(level, /45 seconds to answer/);
      assert.match(level, /0 of 2 successful attempts/);
      assert.deepEqual(errors, []);
      ctx.pass("full baselines, independent daily saves, reload and progression after two successful drills");
    } catch (error) {
      ctx.fail("daily practice journey", error.stack || error.message);
    } finally {
      await context.close();
    }
  }
};
