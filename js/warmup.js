/* A short speaking exercise that works before account creation. */
(function () {
  "use strict";
  const prompt = document.getElementById("samplePrompt");
  const draw = document.getElementById("drawPrompt");
  const count = document.getElementById("topicCount");
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  const topics = [
    prompt.textContent,
    "What could a stranger learn about you from one object on your desk?",
    "When is it worth doing something slowly?",
    "Which ordinary moment would you like to experience again?",
    "What is one rule you would change at school, and why?"
  ];
  let current = 0;
  let deal;
  function showTopic() {
    prompt.textContent = topics[current];
    count.textContent = (current + 1) + " / " + topics.length;
  }
  showTopic();
  count.hidden = false;
  draw.hidden = false;
  draw.addEventListener("click", function () {
    current = (current + 1) % topics.length;
    showTopic();
    if (deal) deal.cancel();
    if (motion.matches && prompt.animate) {
      deal = prompt.animate([
        { opacity: .55, transform: "translateX(12px) rotate(.6deg)" },
        { opacity: 1, transform: "none" }
      ], { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  });
  motion.addEventListener("change", function () {
    if (!motion.matches && deal) deal.cancel();
  });
})();
