/* Daily assignments are reconstructed from one learner's saved section results. */
(function (global) {
  "use strict";

  const skills = ["duration", "content", "structure", "delivery"];
  const sections = {
    impromptu: {
      name: "impromptu speech", prep: 60, speak: 180,
      instructions: "Take one minute to prepare. Give your answer in up to three minutes. Finish early if you have made your point."
    },
    interview: {
      name: "interview", prep: null, speak: null,
      instructions: "Complete the full five-section interview. Answer the picture and follow-up questions as well as the main questions."
    },
    toefl: {
      name: "TOEFL speaking set", prep: null, speak: null,
      instructions: "Complete all four speaking questions. The coach will look across your answers for one skill to practise."
    }
  };
  const drills = {
    duration: {
      title: "Build a longer answer",
      instructions: "State your point. Tell a short story about a specific moment, then explain how it supports your point.",
      successCriterion: "I spoke aloud for at least four fifths of the target time and used a relevant detail to develop my answer."
    },
    content: {
      title: "Support one point",
      instructions: "Choose one reason and one specific detail before you answer. Explain how that detail supports your point.",
      successCriterion: "My answer includes a point, a specific detail and an explanation connecting them."
    },
    structure: {
      title: "Give your answer a clear shape",
      instructions: "Start with a direct answer. Put your example next. Finish by linking the example back to the question.",
      successCriterion: "My opening answers the question and my final sentence returns to that point."
    },
    delivery: {
      title: "Make your ideas easy to follow",
      instructions: "Choose two ideas. Give each its own sentence, with a brief pause between them. Say the answer aloud.",
      successCriterion: "I spoke both ideas aloud and heard a clear pause between them."
    }
  };

  function dayKey(date) {
    // Preserve a caller's local calendar date, including near midnight.
    if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    const local = new Date(date);
    return [local.getFullYear(), String(local.getMonth() + 1).padStart(2, "0"),
      String(local.getDate()).padStart(2, "0")].join("-");
  }

  function baseline(mode, day) {
    const section = sections[mode];
    return {
      mode, day, kind: "baseline", skill: "baseline", completed: false, successes: 0,
      title: "Your first " + section.name, instructions: section.instructions,
      successCriterion: "", reason: "", prepSec: section.prep, speakSec: section.speak, stageIndex: null
    };
  }

  function answerList(result) {
    if (Array.isArray(result.questions) && result.questions.length) return result.questions;
    return [result];
  }

  function wordsPresent(text) {
    return typeof text === "string" && /[\p{L}\p{N}]/u.test(text);
  }

  function excerpt(text) {
    const trimmed = text.trim();
    return trimmed.length <= 150 ? trimmed : trimmed.slice(0, 147).trimEnd() + "…";
  }

  function checkedObservation(result) {
    const observation = result.coachObservation;
    if (!observation || !skills.includes(observation.skill) || !wordsPresent(observation.evidence) ||
        !wordsPresent(observation.feedback)) return null;
    const answers = answerList(result);
    const matches = answer => answer && typeof answer.transcript === "string" &&
      answer.transcript.includes(observation.evidence.trim());
    const i = observation.questionIndex;
    const index = Number.isInteger(i) && i >= 0 ? (matches(answers[i]) ? i : -1) : answers.findIndex(matches);
    if (index < 0) return null;
    return { ...observation, index };
  }

  function shortSpokenAnswer(answer, limit) {
    const elapsed = answer.stats && answer.stats.duration;
    // Elapsed time includes pauses. Only use it alongside a short captured
    // answer and an explicit early finish, and describe the outcome factually.
    return answer.inputMethod === "speech" && answer.finishedEarly === true &&
      Number.isFinite(elapsed) && elapsed > 0 && elapsed < limit &&
      [...answer.transcript.trim()].length < 155;
  }

  function baselineEvidenceIssue(mode, result) {
    const count = answerList(result).filter(answer => answer && wordsPresent(answer.transcript)).length;
    if (count === 0) return "There is no captured answer to review. Check the microphone or type your response on the next attempt.";
    if (mode !== "impromptu" && count < 2) {
      return "Only one answer was captured. Repeat the full session and dictate or type at least two answers so the coach can compare them.";
    }
    return "";
  }

  function diagnose(result) {
    const answers = answerList(result);
    const captured = answers.map((answer, index) => ({answer, index}))
      .filter(({answer}) => answer && wordsPresent(answer.transcript));
    if (!captured.length) return null;
    const observation = checkedObservation(result);
    if (observation) {
      const answer = answers[observation.index];
      if ((observation.skill !== "duration" || shortSpokenAnswer(answer, 90)) &&
          (observation.skill !== "delivery" || answer.inputMethod === "speech")) {
        return {skill: observation.skill, reason: observation.feedback, evidence: observation.evidence,
          index: observation.index};
      }
    }
    const single = result.mode === "impromptu";
    const short = captured.find(({answer}) => shortSpokenAnswer(answer, single ? 70 : 25));
    if (short) return {
      skill: "duration", index: short.index, evidence: excerpt(short.answer.transcript),
      reason: "You finished with time left and a short recorded answer. Practise adding one useful detail."
    };
    // Select the briefest answer that can actually be reviewed. This comparison
    // is within one session. An English-only marker score would penalize other languages.
    const selected = captured.reduce((a, b) =>
      a.answer.transcript.trim().length <= b.answer.transcript.trim().length ? a : b);
    const {answer, index} = selected;
    const stage = answer.label || ("Question " + (index + 1));
    return {
      skill: "content", index, evidence: excerpt(answer.transcript),
      reason: single ? "Use one point from your speech to practise giving a specific example." :
        "Of the answers captured, " + stage + " has the shortest transcript. Try developing one point from that answer."
    };
  }

  function firstDrill(mode, day, result, focus) {
    const skill = focus.skill;
    const stageIndex = mode === "impromptu" ? null : focus.index;
    const answer = answerList(result)[focus.index];
    const section = sections[mode];
    let prepSec = mode === "impromptu" ? section.prep : 15;
    let speakSec = mode === "impromptu" ? section.speak : 45;
    if (mode === "interview") {
      if (Number.isFinite(answer.prepSec)) prepSec = answer.prepSec;
      if (Number.isFinite(answer.speakSec)) speakSec = answer.speakSec;
    }
    if (skill === "duration") {
      speakSec = mode === "impromptu" ? 60 : Math.min(45, speakSec);
    }
    const drill = {mode, day, kind: "drill", skill, ...drills[skill], prepSec, speakSec,
      stageIndex, successes: 0, completed: false, reason: focus.reason};
    if (skill === "content" && mode === "interview") {
      drill.instructions = (answer.label || "").startsWith("Picture")
        ? "Name one detail you can see, describe it precisely, and explain why it supports your answer."
        : "Choose a specific moment from your experience. Explain what happened, what you did, and why it matters for this question.";
    }
    return drill;
  }

  function personalize(assignment, result) {
    const plan = result.trainingPlan;
    const answer = plan && answerList(result)[plan.questionIndex];
    if (!plan || plan.skill !== assignment.skill || !answer || !wordsPresent(plan.evidence) ||
        !String(answer.transcript || "").includes(plan.evidence) || !wordsPresent(plan.exercise) ||
        !wordsPresent(plan.successCriterion)) return assignment;
    // Delivery and duration have timing/self-check criteria used for progression.
    // Personalize the rehearsal while retaining these measurable goals.
    const spoken = plan.skill === "delivery" || plan.skill === "duration";
    return {...assignment, instructions: plan.exercise,
      successCriterion: spoken ? assignment.successCriterion : plan.successCriterion};
  }

  function assess(assignment, result) {
    if (assignment.kind === "baseline") {
      const issue = baselineEvidenceIssue(assignment.mode, result);
      if (issue) return {success: null, canSelfCheck: false, evidence: "", feedback: issue};
    }
    const focus = diagnose(result);
    const skill = assignment.skill;
    const timed = skill === "duration";
    const spoken = timed || skill === "delivery";
    if (!focus && !(assignment.kind === "drill" && spoken)) {
      return {success: null, canSelfCheck: false, evidence: "",
        feedback: "There is no captured answer to review. Check the microphone or type your response on the next attempt."};
    }
    if (assignment.kind === "baseline") return {success: null, canSelfCheck: false,
      feedback: focus.reason, evidence: focus.evidence};

    const answer = answerList(result)[focus ? focus.index : 0] || {};
    const observation = checkedObservation(result);
    const evidence = focus ? focus.evidence : "";
    const elapsed = answer.stats && answer.stats.duration;
    if (focus && timed && answer.inputMethod === "speech" && Number.isFinite(elapsed) &&
        elapsed > 0 && elapsed < assignment.speakSec * 0.8) {
      return {success: false, canSelfCheck: false, evidence,
        feedback: "The speaking clock ran for " + Math.round(elapsed) + " seconds of your " + assignment.speakSec +
          "-second target. Add what happened next in your example, then explain why it matters."};
    }
    // A transcript cannot establish audible pauses or the fraction of a timer
    // spent speaking. Ask the learner to confirm those skills directly.
    if (!spoken && observation && observation.skill === skill && typeof observation.met === "boolean") {
      return {success: observation.met, feedback: observation.feedback, evidence: observation.evidence, canSelfCheck: false};
    }
    if (typeof result.skillSelfCheck === "boolean") {
      return {success: result.skillSelfCheck, canSelfCheck: true, evidence,
        feedback: result.skillSelfCheck ? "You marked the skill as demonstrated in this answer." :
          "You marked this skill for more practice. Try the same target with another question."};
    }
    if (spoken && (!focus || answer.inputMethod !== "speech")) {
      return {success: null, canSelfCheck: true, evidence,
        feedback: "The coach cannot check spoken delivery from this transcript. If you spoke aloud, check the goal against your own performance."};
    }
    return {success: null, canSelfCheck: true, evidence,
      feedback: observation && observation.skill === skill ? observation.feedback :
        "Review your answer against today's goal. Mark whether you demonstrated the skill."};
  }

  const extensions = [
    "Add a consequence: explain what changed after the moment you described.",
    "Add a contrast: describe what might have happened if someone had made a different choice.",
    "Add a second perspective: describe how another person saw the same event.",
    "Add a detail from memory: explain what you saw or heard and how it shaped your view.",
    "Add a qualification: explain when your claim might not hold and why it still matters.",
    "Add a comparison: explain what makes your example different from a familiar alternative.",
    "Add a lesson: explain how this example would change what you do next time.",
    "Add a connection: apply your point to a second situation."
  ];

  function harder(assignment) {
    const next = {...assignment, successes: 0};
    const ceiling = {impromptu: 180, interview: 120, toefl: 45}[next.mode];
    if (next.skill === "duration" && next.speakSec < ceiling) {
      next.speakSec = Math.min(ceiling, next.speakSec + 15);
      const step = Math.max(0, Math.floor((next.speakSec - (next.mode === "impromptu" ? 75 : 60)) / 15));
      const extension = extensions[step % extensions.length];
      next.reason = "You met this goal twice. You now have " + next.speakSec + " seconds to answer.";
      next.instructions = "State your point and give one example. " + extension;
    } else if (next.prepSec > 0) {
      next.prepSec = Math.max(0, next.prepSec - 5);
      next.reason = "You met this goal twice. Try the same task with five fewer seconds to prepare.";
    } else if (next.speakSec < ceiling) {
      next.speakSec = Math.min(ceiling, next.speakSec + 15);
      next.reason = "You met this goal twice. Use the extra speaking time to develop your example.";
    } else {
      next.skill = next.skill === "structure" ? "content" : "structure";
      Object.assign(next, drills[next.skill]);
      next.reason = "You met the goal twice at this timing. Keep the clock and work on a new skill.";
    }
    return next;
  }

  function getAssignment(mode, history, date = new Date()) {
    if (!Object.hasOwn(sections, mode)) throw new RangeError("Unknown practice section: " + mode);
    const day = dayKey(date);
    // If two devices complete the same assignment, keep a single decision for that day.
    // Historical free practice is retained in Previous Work but carries no daily credit.
    const attempts = (Array.isArray(history) ? history : []).filter(result => {
      const a = result && result.dailyPlan && result.dailyPlan.assignment;
      return result && result.mode === mode && a && a.mode === mode && a.day <= day &&
        (a.kind === "baseline" || (a.kind === "drill" && skills.includes(a.skill)));
    }).sort((a, b) => b.dailyPlan.assignment.day.localeCompare(a.dailyPlan.assignment.day) ||
      (a.startedAt || 0) - (b.startedAt || 0) || String(a.id).localeCompare(String(b.id)));
    if (!attempts.length) return baseline(mode, day);
    const latest = attempts[0];
    const assignment = latest.dailyPlan.assignment;
    if (assignment.day === day) return {...assignment, completed: true};
    if (assignment.kind === "baseline") {
      const issue = baselineEvidenceIssue(mode, latest);
      if (issue) return {...baseline(mode, day), title: "Repeat your " + sections[mode].name, reason: issue};
      return personalize(firstDrill(mode, day, latest, diagnose(latest)), latest);
    }

    const assessment = latest.dailyPlan.assessment || assess(assignment, latest);
    const next = {...assignment, day, completed: false, reason: "Practise the same skill on a fresh question.",
      successes: assignment.successes + (assessment.success === true ? 1 : 0)};
    if (next.successes >= 2) return harder(next);
    if (assessment.success === true) next.reason = "You demonstrated this skill once. Try it on another question at the same timing.";
    return personalize(next, latest);
  }

  global.WetalkDailyPlan = {getAssignment, assess};
})(window);
