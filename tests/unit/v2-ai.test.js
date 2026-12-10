/* Coverage for daily coaching via the same proxy call as examiner feedback. */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createWindow, loadScript } = require("../helpers/mock-browser");

const answer = "I took the late bus and missed my chemistry quiz.";
const evidence = "missed my chemistry quiz";
const assessment = {
  skill: "content", questionIndex: 0, met: true, evidence,
  feedback: "Your missed quiz gives a concrete consequence."
};

function fixture(observation, options = {}) {
  const window = createWindow();
  const calls = [];
  window.WetalkLLM = {
    async chat(messages, parameters) {
      calls.push({ messages, parameters });
      if (options.fail) throw Object.assign(new Error("Daily limit"), { code: "quota_exceeded" });
      return JSON.stringify({
        overall: "Connect the example to the question.",
        questions: Array.from({ length: options.answers || 1 }, () => ({ feedback: "A specific example." })),
        trainingPlan: options.plan,
        coachObservation: observation
      });
    }
  };
  loadScript(window, "v2/js/v2-ai.js");
  const payload = {
    rubric: "impromptu", lang: "en", topic: "A time you learned from a mistake",
    daily: { kind: "drill", skill: "content", successCriterion: "Give one concrete example." },
    questions: [{ prompt: "Tell a short story.", transcript: answer }]
  };
  return { ai: window.WetalkV2AI, calls, payload };
}

test("a drill receives grounded coaching and examiner feedback in one request", async () => {
  const { ai, calls, payload } = fixture(assessment);
  const result = await ai.requestFeedback(payload);
  assert.equal(calls.length, 1);
  assert.match(calls[0].messages[1].content, /Give one concrete example/);
  assert.deepEqual(JSON.parse(JSON.stringify(result.coachObservation)), assessment);
  assert.equal(result.questions[0].feedback, "A specific example.");
});

test("discard an ungrounded, misattributed or unrelated mastery judgement", async () => {
  for (const changes of [{ evidence: "won the race" }, { questionIndex: 1 }, { skill: "structure" }]) {
    const { ai, payload } = fixture({ ...assessment, ...changes });
    const result = await ai.requestFeedback(payload);
    assert.equal(result.coachObservation, null);
    assert.ok(result.overall);
  }
});

test("full baseline evaluates every response within the proxy budget in the selected language", async () => {
  const questions = Array.from({ length: 8 }, (_, i) => ({
    label: "Interview section", prompt: "Tell us about a time.".repeat(30),
    transcript: (i === 7 ? "我教她怎么游泳。" : "很久以前。").repeat(450)
  }));
  const { ai, calls, payload } = fixture({
    ...assessment, questionIndex: 7, evidence: "我教她怎么游泳", feedback: "你说清楚了自己的行动。"
  }, { answers: 8 });
  Object.assign(payload, { rubric: "vericant", lang: "zh", questions, daily: { kind: "baseline" } });
  const result = await ai.requestFeedback(payload);
  const { messages, parameters } = calls[0];
  assert.ok(messages.reduce((sum, m) => sum + m.content.length, 0) <= 12000);
  assert.ok(parameters.max_tokens <= 1200);
  assert.match(messages[1].content, /Question 7 .*我教她怎么游泳/s);
  assert.match(messages[1].content, /Practice language: zh/);
  assert.equal(result.coachObservation.met, null);
  assert.equal(result.coachObservation.questionIndex, 7);
});

test("a missing transcript uses local feedback without spending a request", async () => {
  const { ai, calls, payload } = fixture(null);
  payload.questions[0].transcript = " ";
  await assert.rejects(ai.requestFeedback(payload), { code: "no_transcript" });
  assert.equal(calls.length, 0);
});

test("quota errors propagate to the app's local assessment fallback", async () => {
  const { ai, payload } = fixture(assessment, { fail: true });
  await assert.rejects(ai.requestFeedback(payload), { code: "quota_exceeded" });
});

test("training plans need evidence from the reviewed answer and a checkable next step", async () => {
  const plan = {skill: "content", questionIndex: 0, evidence, exercise: "Describe the bus ride, then explain its consequence.",
    successCriterion: "I connected the missed quiz to my point."};
  for (const change of [null, {questionIndex: 3}, {evidence: "I won"}, {skill: "delivery"}, {exercise: ""}]) {
    const {ai, payload} = fixture(assessment, {plan: {...plan, ...change}});
    const result = await ai.requestFeedback(payload);
    assert.deepEqual(JSON.parse(JSON.stringify(result.trainingPlan)), change ? null : plan);
  }
});
