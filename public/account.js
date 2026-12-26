/* Fog of War optional accounts + analytics config bootstrap.
   Guest play never requires an account. */
(function () {
  "use strict";
  window.__fogBlocked = new Set();

  function csrf() {
    var m = document.cookie.match(/fog_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : "";
  }

  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign(
      { "Content-Type": "application/json", "X-CSRF-Token": csrf() },
      opts.headers || {}
    );
    opts.credentials = "same-origin";
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (!r.ok) throw new Error(body.error || "request_failed");
        return body;
      });
    });
  }

  fetch("/api/config", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (cfg) {
      window.__FOG_CONFIG__ = {
        posthogKey: cfg.posthogKey,
        posthogHost: cfg.posthogHost,
        adsEnabled: cfg.adsEnabled,
        showAds: cfg.showAds,
      };
      if (window.FogAnalytics) FogAnalytics.init();
    })
    .catch(function () {});

  function el(tag, text, cls) {
    var e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  }

  function render(panel, data) {
    panel.textContent = "";
    var details = panel.closest ? panel.closest("details") : null;
    if (details && data && data.account) details.open = true;
    document.dispatchEvent(new CustomEvent("fog-account-changed"));
    var title = el("h2", "Account");
    panel.appendChild(title);
    if (data && data.account) {
      window.__fogBlocked = new Set(data.blocked || []);
      panel.appendChild(
        el("p", "Signed in as " + data.account.displayName +
          " (" + data.stats.games + " games, " + data.stats.wins + " wins)")
      );
      if (data.account.removeAds) {
        panel.appendChild(el("p", "Ads are removed for this account."));
      }
      var out = el("button", "Sign out", "btn pill"); out.type = "button";
      out.addEventListener("click", function () {
        api("/api/auth/logout", { method: "POST" }).then(function () {
          render(panel, null);
        });
      });
      var del = el("button", "Delete account", "btn pill"); del.type = "button";
      del.addEventListener("click", function () {
        if (!window.confirm("Delete your account, stats, and history? This cannot be undone.")) return;
        api("/api/auth/account", { method: "DELETE" }).then(function () {
          render(panel, null);
        });
      });
      panel.append(out, del);
      return;
    }
    panel.appendChild(el("p", "Optional. Guests can play everything; an account saves stats and match history."));
    var name = document.createElement("input");
    name.placeholder = "Display name"; name.autocomplete = "nickname";
    name.setAttribute("aria-label", "Display name");
    var email = document.createElement("input");
    email.type = "email"; email.placeholder = "Email"; email.autocomplete = "email";
    email.setAttribute("aria-label", "Email");
    var pass = document.createElement("input");
    pass.type = "password"; pass.placeholder = "Password (10+ characters)";
    pass.autocomplete = "current-password";
    pass.setAttribute("aria-label", "Password");
    var status = el("p", "", "account-status");
    status.setAttribute("role", "status");
    function submit(path, isRegister) {
      var body = { email: email.value, password: pass.value };
      if (isRegister) body.displayName = name.value;
      api(path, { method: "POST", body: JSON.stringify(body) })
        .then(function () {
          if (isRegister && window.FogAnalytics) FogAnalytics.track("account_created", {});
          return api("/api/auth/me");
        })
        .then(function (me) { render(panel, me); })
        .catch(function (err) {
          status.textContent = "Could not sign in: " + err.message.replace(/_/g, " ");
        });
    }
    var login = el("button", "Sign in", "btn pill"); login.type = "button";
    login.addEventListener("click", function () { submit("/api/auth/login", false); });
    var register = el("button", "Create account", "btn pill"); register.type = "button";
    register.addEventListener("click", function () { submit("/api/auth/register", true); });
    panel.append(name, email, pass, login, register, status);
  }

  document.addEventListener("DOMContentLoaded", function () {
    var panel = document.getElementById("accountPanel");
    if (!panel) return;
    api("/api/auth/me")
      .then(function (me) { render(panel, me); })
      .catch(function () { render(panel, null); });
  });

  window.FogAccount = {
    report: function (reportedName, reason) {
      return api("/api/report", {
        method: "POST",
        body: JSON.stringify({ reportedName: reportedName, reason: reason }),
      });
    },
    block: function (blockedName) {
      return api("/api/block", {
        method: "POST",
        body: JSON.stringify({ blockedName: blockedName }),
      }).then(function (r) {
        window.__fogBlocked = new Set(r.blocked || []);
        return r;
      });
    },
  };
})();
