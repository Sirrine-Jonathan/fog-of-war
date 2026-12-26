/*
 * Fog of War analytics.
 *
 * Consent-first and anonymous by design:
 * - Nothing loads and nothing is sent until the player accepts.
 * - No usernames, emails, room ids, or free-form properties are ever sent.
 * - If the server did not inject a PostHog key, this file is fully inert.
 *
 * Server injection (before this script runs):
 *   window.__FOG_CONFIG__ = { posthogKey: "...", posthogHost: "https://us.i.posthog.com" }
 *
 * Test hook: set window.__FOG_ANALYTICS_STUB__ to an array and consented
 * events are pushed there as { event, props } instead of loading PostHog.
 */
(function () {
  "use strict";

  var CONSENT_KEY = "fog_analytics_consent";
  var DEFAULT_HOST = "https://us.i.posthog.com";

  var ALLOWED_EVENTS = {
    landing: true,
    quick_match_start: true,
    match_start: true,
    match_finish: true,
    tutorial_complete: true,
    invite_created: true,
    invite_accepted: true,
    account_created: true,
  };

  var ALLOWED_PROPS = {
    duration_s: true,
    players: true,
    bots: true,
    won: true,
    mode: true,
    board_size: true,
    source: true,
  };

  // Belt and braces: even an allowlisted key is dropped if it ever starts
  // to resemble an identifier.
  var IDENTIFIER_KEY = /user|email|room|name|id/i;

  var memoryConsent = null; // fallback when localStorage is unavailable
  var posthogState = "idle"; // idle | loading | ready | failed
  var pendingEvents = [];
  var bannerElement = null;

  function config() {
    var cfg = window.__FOG_CONFIG__;
    return cfg && typeof cfg === "object" ? cfg : {};
  }

  function posthogKey() {
    var key = config().posthogKey;
    return typeof key === "string" && key.trim() ? key.trim() : null;
  }

  function posthogHost() {
    var host = config().posthogHost;
    if (typeof host !== "string" || !host.trim()) return DEFAULT_HOST;
    return host.trim().replace(/\/+$/, "");
  }

  function stub() {
    return Array.isArray(window.__FOG_ANALYTICS_STUB__)
      ? window.__FOG_ANALYTICS_STUB__
      : null;
  }

  function privacySignal() {
    var nav = window.navigator || {};
    return (
      nav.doNotTrack === "1" ||
      nav.doNotTrack === "yes" ||
      nav.globalPrivacyControl === true
    );
  }

  function getConsent() {
    if (privacySignal()) return "denied";
    var stored = memoryConsent;
    try {
      stored = window.localStorage.getItem(CONSENT_KEY) || stored;
    } catch (err) {
      /* storage blocked: fall back to the in-memory value */
    }
    return stored === "granted" || stored === "denied" ? stored : null;
  }

  function setConsent(value) {
    var consent =
      value === true || value === "granted"
        ? "granted"
        : value === false || value === "denied"
          ? "denied"
          : null;
    if (!consent) return getConsent();

    memoryConsent = consent;
    try {
      window.localStorage.setItem(CONSENT_KEY, consent);
    } catch (err) {
      /* storage blocked: consent lasts for this page only */
    }

    hideConsentBanner();

    if (consent === "granted") {
      loadPostHog();
    } else {
      pendingEvents = [];
      if (
        window.posthog &&
        typeof window.posthog.opt_out_capturing === "function"
      ) {
        try {
          window.posthog.opt_out_capturing();
        } catch (err) {
          /* already opted out or not initialized */
        }
      }
    }
    return consent;
  }

  function sanitizeProps(props) {
    var clean = {};
    if (!props || typeof props !== "object") return clean;
    Object.keys(props).forEach(function (key) {
      if (!ALLOWED_PROPS[key] || IDENTIFIER_KEY.test(key)) return;
      var value = props[key];
      if (typeof value === "number" && isFinite(value)) {
        clean[key] = value;
      } else if (typeof value === "boolean") {
        clean[key] = value;
      } else if (
        typeof value === "string" &&
        value.length <= 40 &&
        value.indexOf("@") === -1
      ) {
        clean[key] = value;
      }
      /* objects, arrays, null, long strings: dropped */
    });
    return clean;
  }

  function loadPostHog() {
    if (posthogState === "loading" || posthogState === "ready") return;
    if (!posthogKey() || privacySignal() || getConsent() !== "granted") return;
    if (stub()) return; // test hook replaces the real loader

    posthogState = "loading";
    var script = document.createElement("script");
    script.async = true;
    script.src = posthogHost() + "/static/array.js";
    script.onload = function () {
      try {
        window.posthog.init(posthogKey(), {
          api_host: posthogHost(),
          autocapture: false,
          capture_pageview: false,
          capture_pageleave: false,
          persistence: "localStorage",
          disable_session_recording: true,
          disable_surveys: true,
          person_profiles: "never",
          respect_dnt: true,
        });
        posthogState = "ready";
        var queued = pendingEvents;
        pendingEvents = [];
        queued.forEach(function (item) {
          capture(item.event, item.props);
        });
      } catch (err) {
        posthogState = "failed";
        pendingEvents = [];
      }
    };
    script.onerror = function () {
      posthogState = "failed";
      pendingEvents = [];
    };
    (document.head || document.documentElement).appendChild(script);
  }

  function capture(event, props) {
    if (
      window.posthog &&
      typeof window.posthog.capture === "function" &&
      getConsent() === "granted" &&
      !privacySignal()
    ) {
      window.posthog.capture(event, props);
      return true;
    }
    return false;
  }

  function track(event, props) {
    if (!ALLOWED_EVENTS[event]) return false;
    if (!posthogKey()) return false; // no key: fully inert
    if (privacySignal() || getConsent() !== "granted") return false;

    var cleanProps = sanitizeProps(props);

    var target = stub();
    if (target) {
      target.push({ event: event, props: cleanProps });
      return true;
    }

    if (posthogState === "ready") return capture(event, cleanProps);
    if (posthogState === "failed") return false;
    pendingEvents.push({ event: event, props: cleanProps });
    loadPostHog();
    return true;
  }

  function injectStyles() {
    if (document.getElementById("fog-consent-style")) return;
    var style = document.createElement("style");
    style.id = "fog-consent-style";
    style.textContent = [
      ".fog-consent-banner{position:fixed;left:1rem;right:1rem;bottom:1rem;z-index:9999;",
      "max-width:26rem;margin:0 auto;padding:1rem 1.25rem;border-radius:0.75rem;",
      "background:#ffffff;color:#1a202c;border:1px solid #cbd5e0;",
      "box-shadow:0 10px 30px rgba(0,0,0,0.25);",
      "font:400 0.95rem/1.45 system-ui,-apple-system,'Segoe UI',sans-serif;",
      "animation:fog-consent-in 200ms ease-out}",
      "@keyframes fog-consent-in{from{opacity:0;transform:translateY(0.5rem)}",
      "to{opacity:1;transform:none}}",
      ".fog-consent-text{margin:0 0 0.75rem}",
      ".fog-consent-text a{color:#2b6cb0;text-decoration:underline}",
      ".fog-consent-actions{display:flex;gap:0.5rem;flex-wrap:wrap}",
      ".fog-consent-button{cursor:pointer;border-radius:0.5rem;",
      "padding:0.5rem 1.1rem;font:inherit;font-weight:600;",
      "border:1px solid #a0aec0;background:transparent;color:inherit}",
      ".fog-consent-accept{background:#2b6cb0;border-color:#2b6cb0;color:#ffffff}",
      ".fog-consent-button:focus-visible{outline:3px solid #90cdf4;outline-offset:2px}",
      "@media (prefers-color-scheme:dark){",
      ".fog-consent-banner{background:#1a202c;color:#edf2f7;border-color:#4a5568}",
      ".fog-consent-text a{color:#90cdf4}",
      ".fog-consent-button{border-color:#718096}",
      ".fog-consent-accept{background:#2b6cb0;border-color:#2b6cb0;color:#ffffff}}",
      "@media (prefers-reduced-motion:reduce){",
      ".fog-consent-banner{animation:none;transition:none}}",
    ].join("");
    (document.head || document.documentElement).appendChild(style);
  }

  function hideConsentBanner() {
    if (bannerElement && bannerElement.parentNode) {
      bannerElement.parentNode.removeChild(bannerElement);
    }
    bannerElement = null;
  }

  function showConsentBanner() {
    if (!posthogKey() || privacySignal()) return null;
    if (bannerElement) return bannerElement;
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", showConsentBanner, {
        once: true,
      });
      return null;
    }

    injectStyles();

    var banner = document.createElement("div");
    banner.className = "fog-consent-banner";
    banner.setAttribute("role", "dialog");
    banner.setAttribute("aria-label", "Analytics consent");
    banner.setAttribute("aria-describedby", "fog-consent-text");

    var text = document.createElement("p");
    text.className = "fog-consent-text";
    text.id = "fog-consent-text";
    text.appendChild(
      document.createTextNode(
        "Help improve Fog of War? With your permission we collect " +
          "anonymous gameplay stats only. No usernames or emails. " +
          "Read our ",
      ),
    );
    var link = document.createElement("a");
    link.href = "/privacy";
    link.textContent = "privacy policy";
    text.appendChild(link);
    text.appendChild(document.createTextNode("."));
    banner.appendChild(text);

    var actions = document.createElement("div");
    actions.className = "fog-consent-actions";

    var accept = document.createElement("button");
    accept.type = "button";
    accept.className = "fog-consent-button fog-consent-accept";
    accept.textContent = "Accept";
    accept.addEventListener("click", function () {
      setConsent("granted");
    });

    var decline = document.createElement("button");
    decline.type = "button";
    decline.className = "fog-consent-button fog-consent-decline";
    decline.textContent = "Decline";
    decline.addEventListener("click", function () {
      setConsent("denied");
    });

    actions.appendChild(accept);
    actions.appendChild(decline);
    banner.appendChild(actions);

    banner.addEventListener("keydown", function (event) {
      if (event.key === "Escape") setConsent("denied");
    });

    document.body.appendChild(banner);
    bannerElement = banner;
    return banner;
  }

  function init() {
    if (!posthogKey()) return null; // inert: no banner, no loading
    if (privacySignal()) return "denied"; // never nag, never send
    var consent = getConsent();
    if (consent === "granted") {
      loadPostHog();
    } else if (consent === null) {
      showConsentBanner();
    }
    return consent;
  }

  window.FogAnalytics = {
    init: init,
    track: track,
    setConsent: setConsent,
    getConsent: getConsent,
    showConsentBanner: showConsentBanner,
  };
})();
