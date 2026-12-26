/**
 * Freemium ad-slot gating. No ad network is integrated: when enabled the
 * client renders a labeled placeholder slot in the lobby / between matches
 * only, never in the live-match HUD.
 *
 * ADS_ENABLED is the master switch and defaults OFF (free beta shows no
 * slots at all). When on, guests and free accounts see slots; an account
 * with the remove_ads entitlement never does. There is no paid-account
 * feature paywall: paying (later) only removes ads.
 */
export interface AdsState {
  /** Master switch from ADS_ENABLED. */
  enabled: boolean;
  /** Whether this viewer should see a slot right now. */
  showAds: boolean;
  /** Signed-in account has the remove-ads entitlement. */
  removeAds: boolean;
  /**
   * Personalized ads are never served by this placeholder. Kept explicit so
   * a future network integration must honor consent + DNT/GPC before this
   * could ever become true.
   */
  personalized: boolean;
}

export function adsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.ADS_ENABLED || "").trim().toLowerCase() === "true";
}

export function adsStateFor(opts: {
  enabled: boolean;
  removeAds?: boolean | null;
}): AdsState {
  const removeAds = opts.removeAds === true;
  return {
    enabled: opts.enabled === true,
    showAds: opts.enabled === true && !removeAds,
    removeAds,
    personalized: false,
  };
}

export function adsStateFromEnv(
  removeAds?: boolean | null,
  env: NodeJS.ProcessEnv = process.env
): AdsState {
  return adsStateFor({ enabled: adsEnabled(env), removeAds });
}
