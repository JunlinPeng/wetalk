/* First-practice attribution. Only two public link labels are accepted.
   Anonymous visits carry the label in the current navigation, never in a
   shared device-wide referral. After sign-in it belongs to one account. */
(function (global) {
  "use strict";

  function valid(value) {
    return value === "social" || value === "student_group" ? value : null;
  }

  function incoming() {
    var params = new URLSearchParams(global.location.search);
    var label = valid(params.get("src"));
    var next = params.get("next") || "";
    if (!label && /^app\.html\?/.test(next)) {
      label = valid(new URLSearchParams(next.slice(next.indexOf("?") + 1)).get("src"));
    }
    return label;
  }

  function link(path) {
    var label = incoming();
    if (!label || !/^(?:index|signin|signup|app)\.html(?:[?#]|$)/.test(path)) return path;
    var url = new URL(path, global.location.href);
    url.searchParams.set("src", label);
    return url.pathname.slice(url.pathname.lastIndexOf("/") + 1) + url.search + url.hash;
  }

  function tagLinks() {
    if (!incoming()) return;
    global.document.querySelectorAll("a[href]").forEach(function (anchor) {
      var path = anchor.getAttribute("href");
      var tagged = link(path);
      if (tagged !== path) anchor.setAttribute("href", tagged);
    });
  }

  var memory = Object.create(null);
  function forAccount(id) {
    if (!id) return null;
    try {
      return valid(global.localStorage.getItem("wetalk.first-source." + id)) || memory[id] || null;
    } catch (e) { return memory[id] || null; }
  }

  function remember(id, label) {
    if (!id || !valid(label)) return null;
    var source = forAccount(id) || label;
    memory[id] = source;
    try { global.localStorage.setItem("wetalk.first-source." + id, source); } catch (e) {}
    return source;
  }

  function connect() {
    var label = incoming();
    var auth = global.WetalkAuth;
    if (!label || !auth || auth.isPreviewMode()) return;
    var client = auth.getClient();
    if (!client) return;
    client.auth.getSession().then(function (result) {
      var session = result.data && result.data.session;
      if (!session || !session.user) return;
      var user = session.user;
      var signupSource = valid((user.user_metadata || {}).wetalk_first_source);
      var source = remember(user.id, signupSource || label);
      // The database accepts only the first claim. History saving also carries
      // this account's label if the request is interrupted by navigation.
      return client.rpc("claim_practice_source", { account_id: user.id, link_source: source });
    }).catch(function () { /* Optional reporting must never interrupt practice. */ });
  }

  global.WetalkPracticeSource = {
    incoming: incoming, link: link, tagLinks: tagLinks, connect: connect, forAccount: forAccount
  };
})(window);
