// Display language belongs to this browser. Practice prompts and saved answers
// keep their original language, even when the interface changes mid-session.
(function (global) {
  "use strict";

  const storageKey = "wetalk.v2.uiLanguage";
  const select = document.getElementById("appLanguage");
  const choices = Array.from(select.options, option => option.value);
  const catalogs = global.WetalkMessages;
  let preference = readPreference();
  let locale;

  function readPreference() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (choices.includes(saved)) return saved;
    } catch (_) { /* Storage may be unavailable in a private session. */ }
    return "system";
  }

  function deviceLocale() {
    const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const tag of preferred) {
      const base = String(tag).toLowerCase().split("-")[0];
      if (base === "zh") return "zh-Hans";
      if (choices.includes(base) && base !== "system") return base;
    }
    return "en";
  }

  function text(source, values) {
    const catalog = catalogs[locale];
    const message = catalog && Object.hasOwn(catalog, source) ? catalog[source] : source;
    if (!values) return message;
    return message.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(values, name) ? values[name] : token);
  }

  // Bind only interface copy. Replacing a label with a prompt or a transcript
  // removes its span, so switching languages cannot overwrite the new content.
  const renderers = new WeakMap();
  function messageNode(source, values) {
    const node = document.createElement("span");
    node.dataset.i18n = typeof source === "function" ? "" : source;
    const render = typeof source === "function" ? source : () => text(source, values);
    renderers.set(node, render);
    node.textContent = render();
    return node;
  }

  function setText(element, source, values) {
    element.replaceChildren(messageNode(source, values));
  }

  const attributes = Array.from(document.querySelectorAll("[data-i18n-attrs]")).flatMap(node =>
    node.dataset.i18nAttrs.split(" ").map(name => ({node, name, source: node.getAttribute(name)}))
  );

  function apply() {
    select.value = preference;
    const next = preference === "system" ? deviceLocale() : preference;
    if (next === locale) return;
    locale = next;
    document.documentElement.lang = locale;
    document.querySelectorAll("[data-i18n]").forEach(node => {
      if (renderers.has(node)) {
        node.textContent = renderers.get(node)();
        return;
      }
      const source = node.dataset.i18n || node.textContent.trim().replace(/\s+/g, " ");
      node.dataset.i18n = source;
      node.textContent = text(source);
    });
    for (const {node, name, source} of attributes) node.setAttribute(name, text(source));
    global.dispatchEvent(new Event("wetalk-languagechange"));
  }

  select.addEventListener("change", () => {
    preference = select.value;
    try { localStorage.setItem(storageKey, preference); } catch (_) { /* Keep the in-memory choice. */ }
    apply();
  });
  global.addEventListener("languagechange", apply);
  global.addEventListener("storage", event => {
    if (event.key !== storageKey && event.key !== null) return;
    preference = readPreference();
    apply();
  });

  global.WetalkLanguage = {text, setText, messageNode, get locale() { return locale; }};
  apply();
})(window);
