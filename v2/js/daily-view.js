/* Display each section's assignment, evidence and next practice in the workspace. */
(function (global) {
  "use strict";

  const {text: t, setText} = global.WetalkLanguage;

  const resources = [
    {
      topic: /\b(music|instruments?|piano|violin|guitar|musicians?)\b|音乐|樂器|乐器|音楽/i,
      starter: "Think of learning one bar of a song or keeping time with someone else. What changed with practice, and how does it support your answer?",
      title: "How playing an instrument benefits your brain",
      url: "https://www.youtube.com/watch?v=R0JKCYZ8hng"
    },
    {
      topic: /\b(bilingual|multilingual|second language|foreign language)\b|双语|雙語|外语|外語/i,
      starter: "Recall a time when knowing a second language helped someone understand a person, a joke or an instruction. Which detail makes your point?",
      title: "The benefits of a bilingual brain",
      url: "https://www.youtube.com/watch?v=MMmOLN5zBLY"
    },
    {
      topic: /\b(solar|renewable energy)\b|太阳能|太陽能/i,
      starter: "Picture solar panels on a school roof. Name one benefit for the school and one condition that would affect that benefit.",
      title: "How do solar panels work?",
      url: "https://ed.ted.com/lessons/how-do-solar-panels-work-richard-komp"
    }
  ];

  function append(parent, tag, text, className) {
    const node = document.createElement(tag);
    if (text) setText(node, text);
    if (className) node.className = className;
    parent.appendChild(node);
    return node;
  }

  function button(parent, text, action) {
    const control = append(parent, "button", text, "btn btn--ghost");
    control.type = "button";
    control.addEventListener("click", action);
    return control;
  }

  function timing(seconds) {
    if (seconds === 0) return t("{count} seconds", {count: 0});
    const minutes = Math.floor(seconds / 60);
    const remainder = seconds % 60;
    if (!minutes) return t("{count} seconds", {count: remainder});
    if (!remainder) return t(minutes === 1 ? "{count} minute" : "{count} minutes", {count: minutes});
    return t("{minutes} min {seconds} sec", {minutes, seconds: remainder});
  }

  function assignmentDetails(parent, assignment) {
    if (Number.isFinite(assignment.speakSec)) {
      append(parent, "p", () => {
        const prep = assignment.prepSec ? t("{time} to prepare", {time: timing(assignment.prepSec)}) : t("Start with the question");
        return prep + " · " + t("Up to {time} to answer", {time: timing(assignment.speakSec)});
      }, "daily-label");
    }
    append(parent, "p", assignment.instructions);
    if (assignment.kind === "drill") {
      append(parent, "h3", "What to aim for");
      append(parent, "p", assignment.successCriterion);
      append(parent, "p", () => t("{count} of 2 successful attempts at this level", {count: assignment.successes}), "daily-label");
    }
  }

  function showProgress(panel, mode, history) {
    const rounds = history.filter(item => item.mode === mode && item.dailyPlan &&
      item.dailyPlan.assignment && item.dailyPlan.assessment)
      .sort((a, b) => b.startedAt - a.startedAt);
    if (!rounds.length) return;
    const details = append(panel, "details", "", "daily-progress");
    append(details, "summary", "Recent progress in this section");
    const list = append(details, "ol", "");
    rounds.slice(0, 7).forEach(round => {
      const { assignment, assessment } = round.dailyPlan;
      const row = append(list, "li", "");
      append(row, "strong", () => assignment.day + " · " + t(assignment.title));
      append(row, "p", assessment.feedback);
    });
  }

  function showSection(mode, assignment, isDaily, onSelectDaily, history) {
    const panel = document.getElementById("dailySection-" + mode);
    panel.replaceChildren();
    panel.hidden = false;
    if (assignment.completed) {
      append(panel, "h2", "Daily assignment complete");
      append(panel, "p", "Your work is saved in Previous Work. You can do extra practice in this section today.");
      showProgress(panel, mode, history);
      return;
    }
    if (isDaily) {
      append(panel, "p", "Today’s assignment", "daily-label");
      append(panel, "h2", assignment.title);
      if (assignment.reason) append(panel, "p", assignment.reason);
      assignmentDetails(panel, assignment);
    } else {
      append(panel, "h2", "Free practice");
      append(panel, "p", "Your daily assignment is still available.");
    }
    const actions = append(panel, "div", "", "daily-options");
    button(actions, isDaily ? "Switch to free practice" : "Return to daily assignment", () => onSelectDaily(!isDaily));
    showProgress(panel, mode, history);
  }

  function showResource(mode, promptText, assignment) {
    const panel = document.getElementById("dailySection-" + mode);
    const previous = panel.querySelector(".daily-resource");
    if (previous) previous.remove();
    if (!assignment || assignment.skill !== "content") return;
    const resource = resources.find(item => item.topic.test(promptText));
    const aside = append(panel, "aside", "", "daily-resource");
    append(aside, "h3", "Build an example");
    let starter;
    if (resource) {
      starter = resource.starter;
    } else if (mode === "interview") {
      starter = /picture|photo/i.test(promptText)
        ? "Choose one visible detail. Where is it in the picture, and what does it suggest?"
        : "Choose a moment you remember. What did you personally say or do, and what happened because of it?";
    } else if (mode === "toefl") {
      starter = "Think of a student affected by your answer. Describe one thing that would happen to them and explain how it supports your point.";
    } else {
      starter = "Bring to mind one moment this topic reminds you of. Who was there, what happened, and which detail helps explain your view?";
    }
    append(aside, "p", starter);
    if (!resource) return;
    const link = append(aside, "a", () => resource.title + " · " + t("TED-Ed (English)"));
    link.href = resource.url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    append(aside, "p", "Watch for one detail you can borrow, then explain it in your own words.");
  }

  function showResult(containerId, result, history, onSelfCheck) {
    const panel = document.getElementById(containerId);
    panel.replaceChildren();
    const plan = result && result.dailyPlan;
    panel.hidden = !(plan && plan.assignment && plan.assessment);
    if (panel.hidden) return;
    const { assignment, assessment } = plan;
    append(panel, "p", () => t("Daily practice · {day}", {day: assignment.day}), "daily-label");
    append(panel, "h2", assignment.title);
    append(panel, "p", assessment.feedback);
    if (assessment.evidence) append(panel, "blockquote", "").textContent = assessment.evidence;
    const hasLaterAssignment = history.some(item => item.mode === result.mode &&
      item.dailyPlan?.assignment?.day > assignment.day);
    if (assessment.canSelfCheck && !hasLaterAssignment && typeof onSelfCheck === "function") {
      append(panel, "h3", typeof result.skillSelfCheck === "boolean" ? "Update your self-check" : "Check your answer");
      append(panel, "p", assignment.successCriterion);
      const actions = append(panel, "div", "", "daily-options");
      button(actions, "I met this goal", () => onSelfCheck(true));
      button(actions, "I’m still working on it", () => onSelfCheck(false));
    }
    const nextDay = new Date(assignment.day + "T12:00:00");
    if (!Number.isFinite(nextDay.getTime())) return;
    nextDay.setDate(nextDay.getDate() + 1);
    const prior = history.filter(item => item.mode === result.mode && item.id !== result.id &&
      (!item.dailyPlan?.assignment || item.dailyPlan.assignment.day < assignment.day) && item.startedAt <= result.startedAt);
    const next = global.WetalkDailyPlan.getAssignment(result.mode, [...prior, result], nextDay);
    const preview = append(panel, "div", "", "daily-next");
    append(preview, "h3", () => t("Next assignment · {title}", {title: t(next.title)}));
    if (next.reason && next.reason !== assessment.feedback) append(preview, "p", next.reason);
    assignmentDetails(preview, next);
  }

  global.WetalkDailyView = { showSection, showResult, showResource };
})(window);
