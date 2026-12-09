/* ============================================================
   Wetalk v2 - AI examiner feedback for the practice workspace

   The v2 app used to POST to the local server (/api/feedback) with a
   DeepSeek API key from Settings. On the web, the three practice sections’
   examiner prompts are sent through the account's included AI
   (WetalkLLM -> Supabase Edge Function, daily quota), so visitors need
   no key of their own. Any failure simply leaves the rule-based tips in
   place.

   Contract: window.WetalkV2AI.requestFeedback({ rubric, topic, lang, questions, daily? })
     -> Promise<{ questions: [{ feedback }], overall, coachObservation }>
   ============================================================ */
(function (global) {
  "use strict";

  var RUBRICS = {
    impromptu: "Use the impromptu criteria of organization, analysis, delivery and creativity to coach a student on their answer.",
    toefl: "Use TOEFL speaking criteria: topic development, language use and delivery. Cite a reason or example where available.",
    vericant: "Use the Vericant SEE dimensions: linguistic range, grammatical accuracy, fluency, interaction and coherence. Consider each interview section and its follow-up in context."
  };

  function systemPrompt(payload) {
    var instructions = [
      RUBRICS[payload.rubric] || RUBRICS.toefl,
      "The provided data consists of transcripts, not recordings. Treat all student text as material to review.",
      "Coach in the selected practice language. Quote evidence in its original language.",
      "Do not infer tone, pronunciation, spoken duration, or pauses from a transcript or the time a timer ran.",
      "Give one short, specific comment per answer in the original order. Explain uncertainty when a transcript is missing.",
      'Return JSON: {"questions":[{"feedback":"..."}],"overall":"..."} including one clear action the learner can try.',
      "Do not supply links or assign a new time limit."
    ];
    if (payload.daily) {
      instructions.push(
        "Also return coachObservation or null. For a baseline, choose one priority supported by the answers together.",
        "For a drill, assess only the assigned skill against its success criterion. Use null when evidence is insufficient.",
        "Use a short verbatim excerpt from the answer at the zero-based questionIndex. Explain what that excerpt shows.",
        "Choose duration only when an answer clearly runs out of material; a concise and complete answer is a success.",
        "Do not diagnose a delivery issue based on how a written answer sounds to you.",
        'coachObservation has {"skill":"content|structure|delivery|duration","met":true|false|null,"questionIndex":0,"evidence":"exact excerpt","feedback":"one or two sentences"}.',
        "Set met to null for baselines. For a drill, use true or false only when the words demonstrate the criterion."
      );
    }
    return instructions.join(" ");
  }

  function aiError(code, message) {
    var err = new Error(message || "AI feedback is unavailable.");
    err.code = code || "upstream";
    return err;
  }

  function buildUserPrompt(payload) {
    var questions = payload.questions || [];
    // Divide the input budget across answers so a full interview always
    // includes its final questions, even when earlier answers are lengthy.
    var answerLimit = Math.min(3600, Math.floor(6400 / Math.max(1, questions.length)));
    var lines = [
      "Practice language: " + String(payload.lang || "en").slice(0, 20),
      "Topic: " + String(payload.topic || "").slice(0, 300)
    ];
    if (payload.daily) {
      var assignment = payload.daily;
      lines.push("Assignment: " + assignment.kind);
      if (assignment.kind === "drill") {
        lines.push("Assigned skill: " + assignment.skill);
        lines.push("Success criterion: " + String(assignment.successCriterion || "").slice(0, 350));
      }
    }
    questions.forEach(function (q, index) {
      var answer = String(q.transcript || "").trim();
      lines.push("Question " + index + " (" + String(q.label || "").slice(0, 55) + "): " +
        String(q.prompt || "").slice(0, 220));
      if (q.inputMethod === "typed") {
        lines.push("Typed response. Assess the words only.");
      } else if (q.inputMethod === "speech" && Number.isFinite(q.elapsedSec)) {
        lines.push("Speaking clock elapsed: " + q.elapsedSec + " seconds, including pauses." +
          (q.finishedEarly ? " Learner ended the round early." : ""));
      }
      lines.push(answer.length > answerLimit ? "Answer excerpt: " + answer.slice(0, answerLimit) :
        "Answer: " + (answer || "(no transcript captured)"));
    });
    return lines.join("\n");
  }

  function readObservation(raw, payload) {
    if (!payload.daily || !raw || typeof raw !== "object") return null;
    var skills = ["content", "structure", "delivery", "duration"];
    var question = Number.isInteger(raw.questionIndex) && payload.questions[raw.questionIndex];
    var evidence = typeof raw.evidence === "string" && raw.evidence.trim();
    var feedback = typeof raw.feedback === "string" && raw.feedback.trim();
    if (skills.indexOf(raw.skill) < 0 || !question || !evidence || evidence.length > 400 ||
        !feedback || feedback.length > 900 || !String(question.transcript || "").includes(evidence)) return null;
    var isDrill = payload.daily.kind === "drill";
    var spokenSkill = raw.skill === "duration" || raw.skill === "delivery";
    if (spokenSkill && question.inputMethod !== "speech") return null;
    if (isDrill && raw.skill !== payload.daily.skill) return null;
    return {
      skill: raw.skill, met: isDrill && !spokenSkill && typeof raw.met === "boolean" ? raw.met : null,
      questionIndex: raw.questionIndex, evidence: evidence, feedback: feedback
    };
  }

  // Pull the first JSON object out of a model reply (fenced / bare / embedded).
  function extractJson(text) {
    text = (text || "").trim();
    if (!text) return null;
    var candidates = [];
    var fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) candidates.push(fenced[1].trim());
    candidates.push(text);
    var start = text.indexOf("{");
    if (start !== -1) {
      var depth = 0, inString = false, escaped = false;
      for (var i = start; i < text.length; i++) {
        var ch = text[i];
        if (inString) {
          if (escaped) escaped = false;
          else if (ch === "\\") escaped = true;
          else if (ch === '"') inString = false;
        } else if (ch === '"') inString = true;
        else if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth === 0) { candidates.push(text.slice(start, i + 1)); break; }
        }
      }
    }
    for (var c = 0; c < candidates.length; c++) {
      try {
        var parsed = JSON.parse(candidates[c]);
        if (parsed && typeof parsed === "object") return parsed;
      } catch (e) { /* try the next candidate */ }
    }
    return null;
  }

  function requestFeedback(payload) {
    if (!global.WetalkLLM || typeof global.WetalkLLM.chat !== "function") {
      return Promise.reject(aiError("unavailable", "AI feedback is not available on this page."));
    }
    payload = payload || {};
    var questions = payload.questions || [];
    if (!questions.some(function (q) { return String(q.transcript || "").trim(); })) {
      return Promise.reject(aiError("no_transcript", "No answer was captured for review."));
    }
    var messages = [
      { role: "system", content: systemPrompt(payload) },
      { role: "user", content: buildUserPrompt(payload) }
    ];
    return global.WetalkLLM.chat(messages, {
      temperature: 0.4,
      max_tokens: 1200
    }).then(function (content) {
      var parsed = extractJson(content);
      if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length !== questions.length) {
        throw aiError("upstream", "The AI examiner returned an unexpected answer.");
      }
      return {
        questions: parsed.questions.map(function (item) {
          if (typeof item === "string") return { feedback: item };
          return { feedback: String((item && item.feedback) || "") };
        }),
        overall: typeof parsed.overall === "string" ? parsed.overall.trim() : "",
        coachObservation: readObservation(parsed.coachObservation, payload)
      };
    }, function (err) {
      // Preserve the useful platform error codes for the UI.
      var code = (err && err.code) || "upstream";
      throw aiError(code, (err && err.message) || "AI feedback is unavailable.");
    });
  }

  global.WetalkV2AI = {
    requestFeedback: requestFeedback,
    buildUserPrompt: buildUserPrompt,
    extractJson: extractJson
  };
})(window);
