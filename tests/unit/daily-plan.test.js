/* Scenario tests for the per-section assignments reconstructed from saved practice. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {createWindow, loadScripts} = require("../helpers/mock-browser");

const win = createWindow();
loadScripts(win, ["v2/js/daily-plan.js"]);
const {getAssignment, assess} = win.WetalkDailyPlan;
const speech = {transcript: "School should start later.", inputMethod: "speech", finishedEarly: true,
  stats: {duration: 38}};
function attempt(assignment, input, id = assignment.day) {
  const result = {...input, id, mode: assignment.mode, dailyPlan: {assignment}};
  result.dailyPlan.assessment = assess(assignment, result);
  return result;
}

test("first impromptu is 60 + 180; interview and TOEFL retain their full baselines", () => {
  const a = getAssignment("impromptu", [], "2026-11-01");
  assert.deepEqual([a.kind, a.prepSec, a.speakSec], ["baseline", 60, 180]);
  for (const mode of ["interview", "toefl"]) {
    const b = getAssignment(mode, [attempt(a,speech)], a.day);
    assert.deepEqual([b.kind, b.completed, b.stageIndex, b.speakSec], ["baseline", false, null, null]);
  }
});

test("the first short spoken response yields a one-minute drill, while typed or absent evidence never does", () => {
  const baseline = getAssignment("impromptu", [], "2026-11-01");
  for (const inputMethod of ["typed", "unknown", "speech"]) {
    const saved = attempt(baseline, {...speech, inputMethod});
    const next = getAssignment("impromptu", [saved], "2026-11-02");
    assert.equal(next.skill, inputMethod === "speech" ? "duration" : "content");
    assert.equal(next.speakSec, inputMethod === "speech" ? 60 : 180);
  }
  const empty = attempt(baseline, {...speech, transcript: ""});
  assert.equal(empty.dailyPlan.assessment.success, null);
  assert.equal(getAssignment("impromptu", [empty], "2026-11-02").kind, "baseline");
});

test("two distinct successful days at one level advance one timing axis; misses, duplicates, and days off add no credit", () => {
  const history = [];
  const mode = "impromptu";
  const baseline = getAssignment(mode, [], "2026-11-01");
  history.push(attempt(baseline, speech));
  const d1 = getAssignment(mode, history, "2026-11-02");
  const met = {...speech, finishedEarly: false, stats:{duration:60}, skillSelfCheck:true};
  history.push(attempt(d1, met));
  history.push(attempt(d1, met, "second-tab"));
  assert.equal(getAssignment(mode, history, d1.day).completed, true);
  const d2 = getAssignment(mode, history, "2026-11-10");
  assert.equal(d2.successes, 1);
  assert.equal(d2.speakSec, 60);
  history.push(attempt(d2, speech)); // 38 seconds on a one-minute drill
  const d3 = getAssignment(mode, history, "2026-11-11");
  assert.equal(d3.successes, 1);
  history.push(attempt(d3, met));
  const d4 = getAssignment(mode, history, "2026-11-12");
  assert.deepEqual([d4.speakSec, d4.prepSec, d4.successes], [75, d1.prepSec, 0]);
  history.push(attempt(d4, {...met,stats:{duration:75}}));
  const d5 = getAssignment(mode,history,"2026-11-13");
  history.push(attempt(d5,{...met,stats:{duration:75}}));
  const d6 = getAssignment(mode,history,"2026-11-14");
  assert.equal(d6.speakSec,90);
  assert.notEqual(d4.instructions,d6.instructions);
});

test("the full interview supplies a follow-up focus using evidence from the individual answers", () => {
  const baseline = getAssignment("interview", [], "2026-11-01");
  const result = attempt(baseline, {
    questions: [
      {transcript:"Building the set took two weeks.", label:"Introduction"},
      {transcript:"We put everything together.", label:"In-depth", prepSec:30, speakSec:90}
    ],
    coachObservation:{skill:"content",met:null, questionIndex:1,evidence:"We put everything together.",
      feedback:"Describe your own part in the group result."}
  });
  const next = getAssignment("interview", [result], "2026-11-02");
  assert.deepEqual([next.stageIndex,next.reason,next.speakSec],[1,"Describe your own part in the group result.",90]);
  assert.equal(getAssignment("toefl",[result],next.day).kind,"baseline");
});

test("TOEFL drills keep the selected question position and progress by reducing preparation", () => {
  const history = [];
  const base = getAssignment("toefl", [], "2026-11-01");
  const questions = [
    {transcript:"Better lighting in the library would help everyone read in the winter."},
    {transcript:"The library is useful."}
  ];
  history.push(attempt(base,{questions}));
  for (const day of ["2026-11-02","2026-11-03"]) {
    const a = getAssignment("toefl",history,day);
    assert.equal(a.stageIndex,1);
    history.push(attempt(a,{questions:[questions[1]],skillSelfCheck:true}));
  }
  const after = getAssignment("toefl",history,"2026-11-04");
  assert.deepEqual([after.prepSec,after.speakSec,after.stageIndex],[10,45,1]);
});

test("unsupported language markers and hallucinated quotes never automatically approve a content drill", () => {
  const a = {kind:"drill", skill:"content", mode:"impromptu"};
  const result = {transcript:"我想说得更清楚。", inputMethod:"typed", lang:"zh",
    coachObservation:{skill:"content",met:true,evidence:"It matters",feedback:"A clear example."}};
  assert.equal(assess(a,result).success,null);
  assert.equal(assess(a,result).canSelfCheck,true);
  assert.equal(assess(a,{...result, skillSelfCheck:false}).success,false);
  const obs = {...result.coachObservation,evidence:"说得更清楚"};
  assert.equal(assess(a,{...result,coachObservation:obs}).success,true);
  assert.equal(assess(a,{...result,coachObservation:{...obs,skill:"structure"}}).success,null);
  assert.equal(assess(a,{...result,transcript:"因为",coachObservation:null}).success,null);
});

test("a clock that ran to zero cannot demonstrate spoken duration or pauses on its own", () => {
  const a = {kind:"drill",skill:"duration",speakSec:60};
  const result = {...speech,stats:{duration:60},coachObservation:{
    skill:"duration",met:true,feedback:"Speaking skill demonstrated.",evidence:speech.transcript}};
  assert.equal(assess(a,result).success,null);
  assert.equal(assess(a,{...result,skillSelfCheck:true}).success,true);
  assert.equal(assess(a,{...result,inputMethod:"typed",stats:{duration:3},skillSelfCheck:true}).success,true);
  assert.equal(assess(a,{...result,transcript:"..."}).canSelfCheck,true);
});

test("old or freely practised sessions and future local dates do not complete today's assignment", () => {
  const a = getAssignment("impromptu", [], new Date(2026,10,10,0,1));
  assert.equal(a.day,"2026-11-10");
  const completed = attempt(a,speech);
  assert.equal(getAssignment(a.mode, [completed], "2026-11-09").completed,false);
  assert.equal(getAssignment(a.mode,[{mode:a.mode,startedAt:Date.now(),...speech}],a.day).kind,"baseline");
});

test("one captured answer from a full session cannot establish a multi-answer baseline", () => {
  for (const mode of ["interview", "toefl"]) {
    const base = getAssignment(mode, [], "2026-11-01");
    const incomplete = attempt(base, {questions: [{transcript:"One response."}, {transcript:"..."}],
      coachObservation:{skill:"content", evidence:"One response.", feedback:"Add an example.", questionIndex:0}});
    assert.match(incomplete.dailyPlan.assessment.feedback, /Only one answer/);
    assert.equal(getAssignment(mode,[incomplete],base.day).completed, true);
    const next = getAssignment(mode,[incomplete],"2026-11-02");
    assert.equal(next.kind,"baseline");
    assert.match(next.reason,/at least two/);
  }
});
