// Exercise the browser recorder, WAV encoding, transcript review, scorer, and
// saved daily plan, with a synthetic microphone and deterministic AI replies.
"use strict";

const assert = require("node:assert/strict");

module.exports = {
  name: "ai-coach",
  requiresBrowser: true,
  async run(ctx) {
    const context = await ctx.browser.newContext({reducedMotion: "reduce"});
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
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      await page.goto(new URL("signup.html", ctx.baseURL).href);
      await page.fill("#email", "coach@example.test");
      await page.fill("#username", "coach");
      await page.fill("#password", "Preview-only-123");
      await page.click("#createBtn");
      await page.waitForURL("**/app.html");
      await page.evaluate(() => {
        WetalkLLM.isPlatformMode = () => true;
        window.recordingsSent = 0;
        window.callsToCoach = 0;
        navigator.mediaDevices.getUserMedia = async () => {
          const audio = new AudioContext();
          const oscillator = audio.createOscillator();
          const destination = audio.createMediaStreamDestination();
          oscillator.connect(destination);
          oscillator.start();
          await audio.resume();
          window.testAudio = audio;
          window.micTrack = destination.stream.getAudioTracks()[0];
          return destination.stream;
        };
        WetalkLLM.transcribe = async (blob) => {
          window.recordingsSent++;
          const data = new DataView(await blob.arrayBuffer());
          if (blob.type !== "audio/wav" || data.getUint32(0) !== 0x52494646 ||
              data.getUint32(24, true) !== 16000 || data.getUint16(22, true) !== 1 ||
              data.getUint32(40, true) !== blob.size - 44 || blob.size < 1000) throw Error("Invalid audio");
          return "I missed the train.";
        };
        WetalkLLM.chat = async (messages) => {
          window.callsToCoach++;
          if (!messages[1].content.includes("I missed the bus.")) throw Error("Expected reviewed answer");
          return JSON.stringify({
            questions: [{feedback: "Your bus example gives the story a clear starting point."}],
            overall: "Describe the consequence of missing the bus.",
            coachObservation: {skill: "content", met: null, questionIndex: 0, evidence: "missed the bus", feedback: "The outcome is missing."},
            trainingPlan: {skill: "content", questionIndex: 0, evidence: "missed the bus",
              exercise: "Describe the bus stop. Explain what happened next.", successCriterion: "I connected an action to its outcome."}
          });
        };
      });
      await page.click("#btnSettings");
      assert.equal(await page.isChecked("#cloudSpeech"), false);
      await page.check("#cloudSpeech");
      await page.click("#btnSettingsSave");
      await page.click('[data-mode="impromptu"]');
      await page.click("#btnSpin");
      await page.click("#btnBegin");
      await page.click("#btnStartPrep");
      await page.click("#btnStartSpeaking");
      await page.waitForFunction(() => document.querySelector("#transcriptStatus").textContent === "Recording");
      await page.waitForFunction(() => window.testAudio.currentTime > 0.65);
      await page.click("#btnFinish");
      await page.locator("#btnUseTranscript").waitFor();
      assert.equal(await page.inputValue("#transcriptManual"), "I missed the train.");
      assert.equal(await page.evaluate(() => window.micTrack.readyState), "ended");
      assert.equal(await page.evaluate(() => window.callsToCoach), 0);
      await page.fill("#transcriptManual", "I missed the bus.");
      await page.click("#btnUseTranscript");
      await page.locator("#resultCoachPlan").waitFor();
      assert.match(await page.innerText("#resultCoachPlan"), /Describe the bus stop/);
      assert.equal(await page.evaluate(() => window.callsToCoach), 1);
      assert.equal(await page.evaluate(() => window.recordingsSent), 1);
      await page.reload();
      await page.click(".history-item");
      assert.match(await page.innerText("#historyCoachPlan"), /connected an action/);
      assert.equal(await page.evaluate(() => WetalkV2.getHistory()[0].transcript), "I missed the bus.");
      assert.equal(await page.evaluate(() => {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        return WetalkDailyPlan.getAssignment("impromptu", WetalkV2.getHistory(), tomorrow).instructions;
      }), "Describe the bus stop. Explain what happened next.");
      ctx.pass("record, review, evaluate, save and personalize tomorrow’s drill");
    } catch (err) {
      ctx.fail("AI coaching journey", err.stack || err.message);
    } finally {
      await context.close();
    }
  }
};
