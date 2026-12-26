import {
  validateUsername,
  validateRoomId,
  validateUserId,
  sanitizeChat,
  validateBotType,
  RateLimiter,
} from "./validation";

describe("validation", () => {
  it("accepts normal usernames, rejects markup and reserved names", () => {
    expect(validateUsername("Alice")).toBe("Alice");
    expect(validateUsername("Blob (BOT)")).toBe("Blob (BOT)");
    expect(validateUsername("<script>alert(1)</script>")).toBeNull();
    expect(validateUsername('x" onerror="alert(1)')).toBeNull();
    expect(validateUsername("System")).toBeNull();
    expect(validateUsername("a")).toBeNull();
    expect(validateUsername("x".repeat(25))).toBeNull();
    expect(validateUsername(42)).toBeNull();
  });

  it("validates room ids and user ids", () => {
    expect(validateRoomId("quick-ab12")).toBe("quick-ab12");
    expect(validateRoomId("../etc")).toBeNull();
    expect(validateRoomId("room with spaces")).toBeNull();
    expect(validateUserId("human_123")).toBe("human_123");
    expect(validateUserId("a b")).toBeNull();
  });

  it("sanitizes chat control characters and length", () => {
    expect(sanitizeChat("  hello\u0000world  ")).toBe("hello world");
    expect(sanitizeChat("x".repeat(600))!.length).toBe(500);
    expect(sanitizeChat("   ")).toBeNull();
    expect(sanitizeChat(null)).toBeNull();
    // Markup stays as inert text; clients render with textContent.
    expect(sanitizeChat("<b>hi</b>")).toBe("<b>hi</b>");
  });

  it("validates bot types", () => {
    expect(validateBotType("titan")).toBe("titan");
    expect(validateBotType("evil")).toBeNull();
  });

  it("rate limits with a sliding window", () => {
    const rl = new RateLimiter(3, 1000);
    expect(rl.allow("k", 0)).toBe(true);
    expect(rl.allow("k", 100)).toBe(true);
    expect(rl.allow("k", 200)).toBe(true);
    expect(rl.allow("k", 300)).toBe(false);
    expect(rl.allow("other", 300)).toBe(true);
    expect(rl.allow("k", 1101)).toBe(true);
  });
});
