/* Freemium ad slots: labeled placeholder only, no ad network code.
   The server decides (ADS_ENABLED + account remove_ads); this file only
   renders into [data-ad-slot] containers, which exist solely on the
   landing/lobby and between-matches/results screens, never in the live
   match HUD. Default off = nothing rendered. */
(function () {
  "use strict";

  function render(state) {
    var slots = document.querySelectorAll("[data-ad-slot]");
    slots.forEach(function (slot) {
      slot.textContent = "";
      if (!state || !state.showAds) return;
      var row = document.createElement("div");
      row.className = "ad-row";
      var box = document.createElement("div");
      box.className = "ad-slot";
      box.setAttribute("role", "complementary");
      box.setAttribute("aria-label", "Advertisement");
      box.dataset.personalized = "false";
      var label = document.createElement("span");
      label.className = "ad-slot-label";
      label.textContent = "Ad";
      var note = document.createElement("span");
      note.className = "ad-slot-note";
      note.textContent = "Ads keep Fog of War free.";
      box.append(label, note);
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-ads";
      remove.textContent = "Remove ads";
      var status = document.createElement("span");
      status.className = "remove-ads-status";
      status.setAttribute("role", "status");
      remove.addEventListener("click", function () {
        status.textContent =
          "Remove ads is not available yet, and nothing is being charged. " +
          "When it launches, it will only remove ads; every game feature stays free.";
      });
      row.append(box, remove);
      slot.append(row, status);
    });
  }

  function refresh() {
    return fetch("/api/ads", { credentials: "same-origin" })
      .then(function (r) { return r.json(); })
      .then(render)
      .catch(function () { render(null); });
  }

  document.addEventListener("DOMContentLoaded", refresh);
  document.addEventListener("fog-account-changed", refresh);
  window.FogAds = { refresh: refresh, render: render };
})();
