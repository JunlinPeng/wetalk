/* A short speaking exercise that works before account creation. */
(function () {
  "use strict";
  const prompt = document.getElementById("samplePrompt");
  const draw = document.getElementById("drawPrompt");
  const topics = [
    prompt.textContent,
    "What could a stranger learn about you from one object on your desk?",
    "When is it worth doing something slowly?",
    "Which ordinary moment would you like to experience again?",
    "What is one rule you would change at school, and why?"
  ];
  let current = 0;
  draw.hidden = false;
  draw.addEventListener("click", function () {
    current = (current + 1) % topics.length;
    prompt.textContent = topics[current];
  });
})();
