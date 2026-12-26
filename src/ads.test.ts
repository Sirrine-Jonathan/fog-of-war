import { adsEnabled, adsStateFor, adsStateFromEnv } from "./ads";
import { MemoryAccountStore } from "./accounts";

describe("freemium ad gating", () => {
  it("defaults off: no slot for guests or accounts when ADS_ENABLED is unset", () => {
    expect(adsEnabled({})).toBe(false);
    expect(adsEnabled({ ADS_ENABLED: "false" })).toBe(false);
    expect(adsEnabled({ ADS_ENABLED: "1" })).toBe(false);
    expect(adsStateFromEnv(null, {})).toEqual({
      enabled: false,
      showAds: false,
      removeAds: false,
      personalized: false,
    });
    expect(adsStateFor({ enabled: false, removeAds: false }).showAds).toBe(false);
  });

  it("enabled + guest (or free account) shows the slot", () => {
    expect(adsEnabled({ ADS_ENABLED: "true" })).toBe(true);
    expect(adsStateFromEnv(null, { ADS_ENABLED: "true" }).showAds).toBe(true);
    expect(adsStateFor({ enabled: true, removeAds: false }).showAds).toBe(true);
  });

  it("enabled + remove_ads account never shows the slot", () => {
    const state = adsStateFromEnv(true, { ADS_ENABLED: "true" });
    expect(state.enabled).toBe(true);
    expect(state.removeAds).toBe(true);
    expect(state.showAds).toBe(false);
  });

  it("new accounts start without remove-ads; the flag can be set and read back", async () => {
    const store = new MemoryAccountStore();
    const account = await store.createAccount(
      "ads@example.com",
      "correct horse battery",
      "Ads Tester"
    );
    expect(account.removeAds).toBe(false);
    const updated = await store.setRemoveAds(account.id, true);
    expect(updated.removeAds).toBe(true);
    const token = await store.createSession(account.id);
    expect((await store.getSessionAccount(token))?.removeAds).toBe(true);
    expect((await store.verifyLogin("ads@example.com", "correct horse battery")).removeAds).toBe(true);
    await expect(store.setRemoveAds("missing", true)).rejects.toMatchObject({
      code: "not_found",
    });
  });
});
