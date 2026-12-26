/** Input validation and rate limiting for socket + HTTP surfaces. */

export const MAX_PLAYERS = 8;

const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.\-()]{0,23}$/;
const ROOM_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]{0,39}$/;

export function validateUsername(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 24) return null;
  if (!USERNAME_RE.test(name)) return null;
  const lower = name.toLowerCase();
  if (lower === "system" || lower === "viewer" || lower === "host") return null;
  return name;
}

export function validateRoomId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const room = raw.trim();
  if (!ROOM_RE.test(room)) return null;
  return room;
}

export function validateUserId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const id = raw.trim();
  if (id.length < 4 || id.length > 80) return null;
  if (!/^[A-Za-z0-9_\-:.]+$/.test(id)) return null;
  return id;
}

export function sanitizeChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const message = raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 500);
  return message.length > 0 ? message : null;
}

export const BOT_TYPES = [
  "blob",
  "arrow",
  "spiral",
  "titan",
  "observer",
  "pipeline",
] as const;
export type BotType = (typeof BOT_TYPES)[number];

export function validateBotType(raw: unknown): BotType | null {
  return typeof raw === "string" && (BOT_TYPES as readonly string[]).includes(raw)
    ? (raw as BotType)
    : null;
}

/** Sliding-window rate limiter keyed by an arbitrary string. */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private limit: number,
    private windowMs: number
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const arr = (this.hits.get(key) || []).filter((t) => t > cutoff);
    if (arr.length >= this.limit) {
      this.hits.set(key, arr);
      return false;
    }
    arr.push(now);
    this.hits.set(key, arr);
    return true;
  }

  sweep(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, arr] of this.hits) {
      const kept = arr.filter((t) => t > cutoff);
      if (kept.length === 0) this.hits.delete(key);
      else this.hits.set(key, kept);
    }
  }
}
