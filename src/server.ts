import express from "express";
import { createServer } from "http";
import { Server, Socket } from "socket.io";
import path from "path";
import crypto from "crypto";
import { Game } from "./game";
import { BotManager } from "./botManager";
import {
  buildFilteredView,
  newPlayerMemory,
  PlayerMemory,
} from "./visibility";
import {
  validateUsername,
  validateRoomId,
  validateUserId,
  sanitizeChat,
  validateBotType,
  RateLimiter,
  MAX_PLAYERS,
  BotType,
} from "./validation";
import { createAccountStore, AccountError } from "./accounts";
import { adsStateFromEnv } from "./ads";

/**
 * Fog of War server.
 *
 * Security posture:
 *  - Fog is enforced here: every seat (human, bot, spectator) receives only
 *    its filtered view (see visibility.ts). Spectators are fogged unless the
 *    host opts into open spectating.
 *  - Identity is bound to the socket at set_username; abandon/leave/chat use
 *    socket identity, never client-supplied ids. Reconnecting to a seat
 *    requires the per-seat reconnect token issued at join.
 *  - Usernames/rooms/chat are validated server-side; clients render with
 *    textContent.
 *  - Rate limits on chat, attacks, room creation, joins, and logins.
 *  - Rooms expire; disconnects get a reconnect grace period instead of
 *    instant elimination.
 */

const RECONNECT_GRACE_MS = 90_000;
const ROOM_IDLE_MS = 30 * 60_000;
const MAX_ROOMS = 500;

const app = express();
const server = createServer(app);
const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });

const { store: accounts, production: accountsProduction } =
  createAccountStore();
if ((accounts as any).init) {
  (accounts as any).init().catch((err: Error) => {
    console.error("account store init failed:", err.message);
  });
}

interface Room {
  id: string;
  game: Game;
  hostSocketId: string | null;
  openSpectating: boolean;
  memories: Map<string, PlayerMemory>; // userId -> fog memory
  seatTokens: Map<string, string>; // userId -> sha256(reconnect token)
  accountByUserId: Map<string, string>;
  eliminations: Map<number, number>;
  startedAt: number;
  lastActivity: number;
  updateTimer: NodeJS.Timeout | null;
  graceTimers: Map<string, NodeJS.Timeout>;
  autoStart: boolean;
  tutorial: boolean;
  ended: boolean;
}

const rooms = new Map<string, Room>();
const playerRooms = new Map<string, string>(); // socketId -> roomId
const history = new Map<string, any[]>();

const chatLimiter = new RateLimiter(10, 10_000);
const attackLimiter = new RateLimiter(120, 10_000);
const joinLimiter = new RateLimiter(30, 60_000);
const roomCreateLimiter = new RateLimiter(10, 60_000);
const loginLimiter = new RateLimiter(10, 5 * 60_000);
const registerLimiter = new RateLimiter(5, 60 * 60_000);

const botManager = new BotManager(
  process.env.PUBLIC_URL ||
    process.env.RENDER_EXTERNAL_URL ||
    `http://localhost:${process.env.PORT || 5173}`
);

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function publicPlayers(room: Room) {
  return room.game.getState().players.map((p) => ({
    username: p.username,
    index: p.index,
    isBot: p.isBot,
    eliminated: !!p.eliminated,
  }));
}

function systemMessage(roomId: string, message: string) {
  io.to(roomId).emit("chat_message", {
    username: "System",
    message,
    playerIndex: -1,
    timestamp: new Date().toISOString(),
    isSystem: true,
  });
}

async function sendGameInfo(room: Room) {
  const sockets = await io.in(room.id).fetchSockets();
  const spectatorCount = sockets.filter((s) => s.data.isViewer).length;
  const host = sockets.find((s) => s.id === room.hostSocketId);
  const playerSocketMap: Record<string, string> = {};
  for (const s of sockets) {
    if (s.data.playerIndex !== undefined && s.data.playerIndex >= 0) {
      playerSocketMap[String(s.data.playerIndex)] = s.id;
    }
  }
  io.to(room.id).emit("game_info", {
    spectatorCount,
    hostName: host?.data.username || null,
    hostSocketId: room.hostSocketId,
    playerSocketMap,
    openSpectating: room.openSpectating,
  });
}

function isHost(room: Room, socket: Socket): boolean {
  return room.hostSocketId === socket.id;
}

function createRoom(id: string, opts: Partial<Room> = {}): Room {
  const room: Room = {
    id,
    game: new Game(id),
    hostSocketId: null,
    openSpectating: false,
    memories: new Map(),
    seatTokens: new Map(),
    accountByUserId: new Map(),
    eliminations: new Map(),
    startedAt: 0,
    lastActivity: Date.now(),
    updateTimer: null,
    graceTimers: new Map(),
    autoStart: false,
    tutorial: false,
    ended: false,
    ...opts,
  };
  rooms.set(id, room);
  return room;
}

function destroyRoom(room: Room) {
  if (room.updateTimer) clearInterval(room.updateTimer);
  for (const t of room.graceTimers.values()) clearTimeout(t);
  room.game.stop();
  botManager.removeAllBotsFromRoom(room.id);
  rooms.delete(room.id);
}

// Room TTL / cleanup
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    const sockets = io.sockets.adapter.rooms.get(room.id);
    const occupied = !!sockets && sockets.size > 0;
    if (!occupied && now - room.lastActivity > ROOM_IDLE_MS) {
      destroyRoom(room);
    } else if (room.ended && now - room.lastActivity > 10 * 60_000) {
      destroyRoom(room);
    }
  }
  chatLimiter.sweep();
  attackLimiter.sweep();
  joinLimiter.sweep();
  roomCreateLimiter.sweep();
}, 60_000).unref();

function memoryFor(room: Room, userId: string): PlayerMemory {
  let m = room.memories.get(userId);
  if (!m) {
    m = newPlayerMemory();
    room.memories.set(userId, m);
  }
  return m;
}

/** Send one socket its fog-filtered view. */
function sendView(room: Room, socket: Socket) {
  const state = room.game.getState();
  const playerIndex =
    socket.data.playerIndex !== undefined ? socket.data.playerIndex : -1;
  const view = buildFilteredView(
    state,
    playerIndex,
    memoryFor(room, socket.data.userId || socket.id),
    room.openSpectating
  );
  socket.emit("game_update", {
    cities_diff: [0, view.cities.length, ...view.cities],
    lookoutTowers_diff: [
      0,
      view.lookoutTowers.length,
      ...view.lookoutTowers,
    ],
    map_diff: [0, view.mapData.length, ...view.mapData],
    capitals: view.capitals,
    players: publicPlayers(room),
    turn: state.turn,
    gameMode: state.gameMode,
    swampDrains: (state.swampDrains || []).filter(
      (d) => playerIndex < 0 || d.player === playerIndex
    ),
  });
}

async function broadcastViews(room: Room) {
  const sockets = await io.in(room.id).fetchSockets();
  for (const s of sockets) {
    const sock = io.sockets.sockets.get(s.id);
    if (sock) sendView(room, sock);
  }
}

async function finishGame(room: Room) {
  const state = room.game.getState();
  room.ended = true;
  room.lastActivity = Date.now();
  if (room.updateTimer) {
    clearInterval(room.updateTimer);
    room.updateTimer = null;
  }
  io.to(room.id).emit("game_won", { winner: state.winner ?? -1 });

  const summary = {
    roomId: room.id,
    endTime: new Date().toISOString(),
    winner: state.winner ?? -1,
    durationS: room.startedAt
      ? Math.round((Date.now() - room.startedAt) / 1000)
      : 0,
    players: publicPlayers(room),
  };
  const list = history.get(room.id) || [];
  list.push(summary);
  history.set(room.id, list.slice(-20));

  // Record stats for signed-in players.
  for (const p of state.players) {
    const accountId = room.accountByUserId.get(p.id);
    if (!accountId || p.isBot) continue;
    accounts
      .recordMatch(accountId, {
        won: state.winner === p.index,
        eliminations: room.eliminations.get(p.index) || 0,
        territories: room.game.territoryCount(p.index),
        players: state.players.length,
      })
      .catch(() => undefined);
  }

  // Reset for a rematch: humans keep seats, bots leave.
  const sockets = await io.in(room.id).fetchSockets();
  const humans = sockets.filter(
    (s) => s.data.playerIndex >= 0 && !s.data.isBotSeat
  );
  botManager.removeAllBotsFromRoom(room.id);
  room.game.reset();
  room.memories.clear();
  room.eliminations.clear();
  room.ended = false;
  room.hostSocketId = null;
  for (const s of humans) {
    const sock = io.sockets.sockets.get(s.id);
    if (!sock) continue;
    const idx = room.game.addPlayer(
      sock.data.userId,
      sock.data.username,
      false
    );
    sock.data.playerIndex = idx;
    sock.data.isViewer = idx < 0;
    if (!room.hostSocketId && idx >= 0) room.hostSocketId = sock.id;
    sock.emit("player_joined", {
      players: publicPlayers(room),
      yourPlayerIndex: idx,
    });
  }
  io.to(room.id).emit("player_joined", { players: publicPlayers(room) });
  await sendGameInfo(room);
}

async function startGame(room: Room): Promise<boolean> {
  const state = room.game.getState();
  if (room.game.isStarted() || state.players.length < 2) return false;
  room.memories.clear();
  room.eliminations.clear();
  room.game.startGame();
  room.startedAt = Date.now();
  room.lastActivity = Date.now();
  systemMessage(room.id, "Game has started. Good luck to all players!");

  const sockets = await io.in(room.id).fetchSockets();
  for (const s of sockets) {
    const sock = io.sockets.sockets.get(s.id);
    if (!sock) continue;
    const view = buildFilteredView(
      room.game.getState(),
      sock.data.playerIndex ?? -1,
      memoryFor(room, sock.data.userId || sock.id),
      room.openSpectating
    );
    sock.emit("game_start", {
      playerIndex: sock.data.playerIndex ?? -1,
      replay_id: room.id,
      mapData: view.mapData,
      isNewGame: true,
    });
  }
  await broadcastViews(room);

  room.updateTimer = setInterval(async () => {
    room.lastActivity = Date.now();
    if (room.game.isEnded()) {
      await finishGame(room);
      return;
    }
    await broadcastViews(room);
  }, 100);
  room.updateTimer.unref();
  return true;
}

// ---------------------------------------------------------------- HTTP ---

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://us.i.posthog.com https://eu.i.posthog.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data:",
      "media-src 'self'",
      "connect-src 'self' ws: wss: https://us.i.posthog.com https://eu.i.posthog.com",
      "font-src 'self' https://fonts.gstatic.com",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; ")
  );
  next();
});
app.use(express.json({ limit: "16kb" }));

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, uptimeS: Math.round(process.uptime()) });
});

app.get("/api/config", async (req, res) => {
  const account = await sessionAccount(req);
  const ads = adsStateFromEnv(account?.removeAds);
  res.json({
    posthogKey: process.env.POSTHOG_KEY || null,
    posthogHost: process.env.POSTHOG_HOST || "https://us.i.posthog.com",
    accountsProduction,
    adsEnabled: ads.enabled,
    showAds: ads.showAds,
    ads,
  });
});

/** Freemium ad state for the current viewer (guest or signed-in account). */
app.get("/api/ads", async (req, res) => {
  const account = await sessionAccount(req);
  res.json(adsStateFromEnv(account?.removeAds));
});

function parseCookies(req: express.Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(
        part.slice(idx + 1).trim()
      );
    }
  }
  return out;
}

function cookieFlags(req: express.Request): string {
  const secure =
    req.secure || req.headers["x-forwarded-proto"] === "https"
      ? "; Secure"
      : "";
  return `; Path=/; SameSite=Lax${secure}`;
}

function setSessionCookies(
  req: express.Request,
  res: express.Response,
  token: string
) {
  const csrf = crypto.randomBytes(24).toString("base64url");
  res.setHeader("Set-Cookie", [
    `fog_session=${token}; HttpOnly; Max-Age=${30 * 24 * 3600}${cookieFlags(req)}`,
    `fog_csrf=${csrf}; Max-Age=${30 * 24 * 3600}${cookieFlags(req)}`,
  ]);
}

function requireCsrf(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const cookies = parseCookies(req);
  const header = req.headers["x-csrf-token"];
  if (!cookies.fog_csrf || header !== cookies.fog_csrf) {
    res.status(403).json({ error: "csrf" });
    return;
  }
  next();
}

async function sessionAccount(req: express.Request) {
  const token = parseCookies(req).fog_session;
  if (!token) return null;
  return accounts.getSessionAccount(token).catch(() => null);
}

function accountErrorStatus(err: unknown): number {
  if (err instanceof AccountError) {
    if (err.code === "email_taken") return 409;
    if (err.code === "invalid_credentials") return 401;
    if (err.code === "not_found") return 404;
    return 400;
  }
  return 500;
}

app.post("/api/auth/register", async (req, res) => {
  const ip = req.ip || "unknown";
  if (!registerLimiter.allow(ip)) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }
  try {
    const { email, password, displayName } = req.body || {};
    const account = await accounts.createAccount(email, password, displayName);
    const token = await accounts.createSession(account.id);
    setSessionCookies(req, res, token);
    res.status(201).json({ account });
  } catch (err) {
    res
      .status(accountErrorStatus(err))
      .json({ error: err instanceof AccountError ? err.code : "error" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const key = `${req.ip || "unknown"}:${String(email || "").toLowerCase()}`;
  if (!loginLimiter.allow(key)) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }
  try {
    const account = await accounts.verifyLogin(email, password);
    const token = await accounts.createSession(account.id);
    setSessionCookies(req, res, token);
    res.json({ account });
  } catch (err) {
    res
      .status(accountErrorStatus(err))
      .json({ error: err instanceof AccountError ? err.code : "error" });
  }
});

app.post("/api/auth/logout", requireCsrf, async (req, res) => {
  const token = parseCookies(req).fog_session;
  if (token) await accounts.deleteSession(token).catch(() => undefined);
  res.setHeader("Set-Cookie", [
    `fog_session=; HttpOnly; Max-Age=0${cookieFlags(req)}`,
    `fog_csrf=; Max-Age=0${cookieFlags(req)}`,
  ]);
  res.json({ ok: true });
});

app.get("/api/auth/me", async (req, res) => {
  const account = await sessionAccount(req);
  if (!account) {
    res.status(401).json({ error: "not_signed_in" });
    return;
  }
  const [stats, matches, blocked] = await Promise.all([
    accounts.getStats(account.id),
    accounts.getHistory(account.id, 10),
    accounts.listBlocked(account.id),
  ]);
  res.json({ account, stats, matches, blocked, ads: adsStateFromEnv(account.removeAds) });
});

app.delete("/api/auth/account", requireCsrf, async (req, res) => {
  const account = await sessionAccount(req);
  if (!account) {
    res.status(401).json({ error: "not_signed_in" });
    return;
  }
  await accounts.deleteAccount(account.id);
  res.setHeader("Set-Cookie", [
    `fog_session=; HttpOnly; Max-Age=0${cookieFlags(req)}`,
    `fog_csrf=; Max-Age=0${cookieFlags(req)}`,
  ]);
  res.json({ ok: true });
});

app.post("/api/report", requireCsrf, async (req, res) => {
  const account = await sessionAccount(req);
  if (!account) {
    res.status(401).json({ error: "not_signed_in" });
    return;
  }
  const reportedName = validateUsername(req.body?.reportedName);
  const reason = sanitizeChat(req.body?.reason);
  if (!reportedName || !reason) {
    res.status(400).json({ error: "invalid" });
    return;
  }
  await accounts.reportUser(account.id, reportedName, reason);
  res.json({ ok: true });
});

app.post("/api/block", requireCsrf, async (req, res) => {
  const account = await sessionAccount(req);
  if (!account) {
    res.status(401).json({ error: "not_signed_in" });
    return;
  }
  const blockedName = validateUsername(req.body?.blockedName);
  if (!blockedName) {
    res.status(400).json({ error: "invalid" });
    return;
  }
  await accounts.blockUser(account.id, blockedName);
  res.json({ ok: true, blocked: await accounts.listBlocked(account.id) });
});

/**
 * Local dev/test only: flip your own remove-ads flag so the hidden-slot
 * state can be verified without a purchase flow. Hard-disabled in
 * production and unless FOG_DEV_TOOLS=true is set explicitly.
 */
app.post("/api/dev/remove-ads", requireCsrf, async (req, res) => {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.FOG_DEV_TOOLS !== "true"
  ) {
    res.status(404).json({ error: "not_found" });
    return;
  }
  const account = await sessionAccount(req);
  if (!account) {
    res.status(401).json({ error: "not_signed_in" });
    return;
  }
  const updated = await accounts.setRemoveAds(
    account.id,
    req.body?.removeAds !== false
  );
  res.json({ account: updated, ads: adsStateFromEnv(updated.removeAds) });
});

function randomRoomId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

app.post("/api/quick-match", (req, res) => {
  if (!roomCreateLimiter.allow(req.ip || "unknown")) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }
  if (rooms.size >= MAX_ROOMS) {
    res.status(503).json({ error: "busy" });
    return;
  }
  const id = randomRoomId("quick");
  const room = createRoom(id, { autoStart: true });
  for (const bot of ["blob", "arrow", "spiral"] as BotType[]) {
    botManager.inviteBot(bot, id);
  }
  void room;
  res.json({ roomId: id });
});

app.post("/api/tutorial", (req, res) => {
  if (!roomCreateLimiter.allow(req.ip || "unknown")) {
    res.status(429).json({ error: "rate_limited" });
    return;
  }
  if (rooms.size >= MAX_ROOMS) {
    res.status(503).json({ error: "busy" });
    return;
  }
  const id = randomRoomId("tutorial");
  const room = createRoom(id, { autoStart: true, tutorial: true });
  room.game.setGameOptions({
    boardSize: "tiny",
    cityDensity: "high",
    towerDensity: "high",
    mountainDensity: "low",
    swampDensity: 0,
  });
  botManager.inviteBot("blob", id);
  res.json({ roomId: id });
});

app.get("/api/history/:gameId", (req, res) => {
  const gameId = validateRoomId(req.params.gameId);
  const list = gameId ? history.get(gameId) || [] : [];
  res.json({ gameId, totalGames: list.length, games: list });
});

app.use(
  express.static(path.join(__dirname, "../public"), {
    setHeaders: (res, filePath) => {
      if (/\.(html)$/.test(filePath)) {
        res.setHeader("Cache-Control", "no-cache");
      } else {
        res.setHeader("Cache-Control", "public, max-age=3600");
      }
    },
  })
);

const page = (file: string) => (_req: express.Request, res: express.Response) =>
  res.sendFile(path.join(__dirname, "../public", file));

app.get("/", page("index.html"));
app.get("/about", page("about.html"));
app.get("/how-to-play", page("how-to-play.html"));
app.get("/controls", page("controls.html"));
app.get("/specification", page("specification.html"));
app.get("/credits", page("credits.html"));
app.get("/terms", page("terms.html"));
app.get("/privacy", page("privacy.html"));
app.get("/refund", page("refund.html"));
app.get("/conduct", page("conduct.html"));
app.get("/game/:roomId", (req, res) => {
  if (!validateRoomId(req.params.roomId)) {
    res.status(400).send("Invalid room name");
    return;
  }
  res.sendFile(path.join(__dirname, "../public/game.html"));
});

// -------------------------------------------------------------- Sockets ---

function looksLikeBot(socket: Socket, userId: string): boolean {
  const ua = String(socket.handshake.headers["user-agent"] || "");
  return (
    ua.includes("node") ||
    ua.includes("socket.io-client") ||
    userId.startsWith("bot_")
  );
}

io.on("connection", (socket) => {
  socket.data.playerIndex = -1;
  socket.data.isViewer = true;

  // Link signed-in account, if any, for stats.
  const cookieHeader = socket.handshake.headers.cookie || "";
  const sessionMatch = cookieHeader.match(/fog_session=([^;]+)/);
  if (sessionMatch) {
    accounts
      .getSessionAccount(decodeURIComponent(sessionMatch[1]))
      .then((account) => {
        if (account) socket.data.accountId = account.id;
      })
      .catch(() => undefined);
  }

  socket.on("set_username", (userId: unknown, username: unknown) => {
    const id = validateUserId(userId);
    if (!id) {
      socket.emit("join_error", { reason: "invalid_user" });
      return;
    }
    if (
      socket.data.userId &&
      socket.data.userId !== id &&
      !(socket.data.viewerIntent && socket.data.playerIndex < 0)
    ) {
      return; // identity bound once seated as a player
    }
    socket.data.userId = id;
    if (username === "Viewer") {
      socket.data.username = "Viewer";
      socket.data.viewerIntent = true;
      return;
    }
    const name = validateUsername(username);
    if (!name) {
      socket.emit("join_error", { reason: "invalid_username" });
      return;
    }
    socket.data.username = name;
    socket.data.viewerIntent = false;
  });

  socket.on("get_current_room", () => {
    socket.emit("current_room", { room: playerRooms.get(socket.id) || null });
  });

  socket.on(
    "join_private",
    async (gameIdRaw: unknown, _userId: unknown, reconnectToken?: unknown) => {
      const gameId = validateRoomId(gameIdRaw);
      if (!gameId || !socket.data.userId || !socket.data.username) {
        socket.emit("join_error", { reason: "invalid_join" });
        return;
      }
      if (!joinLimiter.allow(socket.id)) {
        socket.emit("join_error", { reason: "rate_limited" });
        return;
      }
      const userId: string = socket.data.userId;
      const username: string = socket.data.username;
      const isBotSeat = looksLikeBot(socket, userId);
      socket.data.isBotSeat = isBotSeat;

      let room = rooms.get(gameId);
      if (!room) {
        if (rooms.size >= MAX_ROOMS) {
          socket.emit("join_error", { reason: "busy" });
          return;
        }
        if (!roomCreateLimiter.allow(socket.handshake.address || socket.id)) {
          socket.emit("join_error", { reason: "rate_limited" });
          return;
        }
        room = createRoom(gameId);
      }
      room.lastActivity = Date.now();

      // Leave a previous room cleanly.
      const previousId = playerRooms.get(socket.id);
      if (previousId && previousId !== gameId) {
        socket.leave(previousId);
        playerRooms.delete(socket.id);
        socket.data.playerIndex = -1;
      }

      await socket.join(gameId);
      playerRooms.set(socket.id, gameId);
      const state = room.game.getState();
      const existing = state.players.find((p) => p.id === userId);

      const joinAsViewer = async () => {
        socket.data.isViewer = true;
        socket.data.playerIndex = -1;
        socket.emit("player_joined", { players: publicPlayers(room!) });
        await sendGameInfo(room!);
        if (room!.game.isStarted() && !room!.game.isEnded()) {
          socket.emit("game_start", {
            playerIndex: -1,
            replay_id: gameId,
            isNewGame: false,
          });
          sendView(room!, socket);
        }
      };

      if (socket.data.viewerIntent) {
        await joinAsViewer();
        return;
      }

      if (existing) {
        // Seat exists: reconnect requires the seat token (bots included).
        const expected = room.seatTokens.get(userId);
        const provided =
          typeof reconnectToken === "string" ? sha256(reconnectToken) : null;
        const tokenOk = expected && provided && expected === provided;
        const sameLiveSocket = [...io.sockets.sockets.values()].some(
          (s) => s.id !== socket.id && s.data.userId === userId && s.connected
        );
        if (!tokenOk && (room.game.isStarted() || sameLiveSocket)) {
          socket.emit("join_error", { reason: "seat_taken" });
          await joinAsViewer();
          return;
        }
        if (existing.eliminated) {
          await joinAsViewer();
          return;
        }
        const grace = room.graceTimers.get(userId);
        if (grace) {
          clearTimeout(grace);
          room.graceTimers.delete(userId);
        }
        socket.data.playerIndex = existing.index;
        socket.data.isViewer = false;
        if (socket.data.accountId) {
          room.accountByUserId.set(userId, socket.data.accountId);
        }
        socket.emit("joined_as_player", { playerIndex: existing.index });
        io.to(gameId).emit("player_joined", {
          players: publicPlayers(room),
          newPlayerIndex: existing.index,
        });
        await sendGameInfo(room);
        if (room.game.isStarted() && !room.game.isEnded()) {
          socket.emit("game_start", {
            playerIndex: existing.index,
            replay_id: gameId,
            isNewGame: false,
          });
          sendView(room, socket);
          systemMessage(gameId, `${username} reconnected`);
        }
        return;
      }

      if (room.game.isStarted() && !room.game.isEnded()) {
        await joinAsViewer();
        return;
      }
      if (state.players.length >= MAX_PLAYERS) {
        socket.emit("game_full", { reason: "Room is full (8 players)" });
        await joinAsViewer();
        return;
      }
      const nameTaken = state.players.some(
        (p) => p.username.toLowerCase() === username.toLowerCase()
      );
      if (nameTaken) {
        socket.emit("username_taken", { username });
        return;
      }

      const playerIndex = room.game.addPlayer(userId, username, isBotSeat);
      if (playerIndex < 0) {
        socket.emit("join_error", { reason: "cannot_join" });
        return;
      }
      socket.data.playerIndex = playerIndex;
      socket.data.isViewer = false;
      const token = crypto.randomBytes(24).toString("base64url");
      room.seatTokens.set(userId, sha256(token));
      if (socket.data.accountId) {
        room.accountByUserId.set(userId, socket.data.accountId);
      }
      if (!room.hostSocketId && !isBotSeat) room.hostSocketId = socket.id;
      socket.emit("joined_as_player", { playerIndex, reconnectToken: token });
      systemMessage(gameId, `${username} joined the game`);
      io.to(gameId).emit("player_joined", {
        players: publicPlayers(room),
        newPlayerIndex: playerIndex,
      });
      await sendGameInfo(room);

      if (room.autoStart && !room.game.isStarted()) {
        const players = room.game.getState().players;
        const humans = players.filter((p) => !p.isBot).length;
        const bots = players.filter((p) => p.isBot).length;
        const needed = room.tutorial ? 1 : 3;
        if (humans >= 1 && bots >= needed) {
          setTimeout(() => void startGame(room!), 600).unref();
        }
      }
    }
  );

  socket.on("join_as_viewer", async (data: any) => {
    const gameId = validateRoomId(data?.gameId);
    if (!gameId) return;
    socket.data.viewerIntent = true;
    socket.data.username = socket.data.username || "Viewer";
    socket.data.userId =
      socket.data.userId || `viewer_${crypto.randomBytes(6).toString("hex")}`;
    socket.emit("viewer_mode", { gameId });
  });

  const roomOf = (): Room | null => {
    const id = playerRooms.get(socket.id);
    return id ? rooms.get(id) || null : null;
  };

  socket.on("transfer_host", async (gameId: unknown, targetSocketId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    const target = io.sockets.sockets.get(String(targetSocketId));
    if (
      target &&
      playerRooms.get(target.id) === room.id &&
      target.data.playerIndex >= 0 &&
      !target.data.isBotSeat
    ) {
      room.hostSocketId = target.id;
      await sendGameInfo(room);
    }
  });

  socket.on("kick_bot", async (gameId: unknown, botUserId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    if (room.game.isStarted()) return;
    const bot = room.game
      .getState()
      .players.find(
        (p) =>
          p.isBot &&
          (p.id === botUserId ||
            (typeof botUserId === "number" && p.index === botUserId))
      );
    if (!bot) return;
    if (room.game.removePlayer(bot.id)) {
      room.seatTokens.delete(bot.id);
      const type = validateBotType(
        bot.username.replace(/ \(BOT\)$/, "").toLowerCase()
      );
      if (type) botManager.removeBot(type, room.id);
      systemMessage(room.id, `${bot.username} was removed from the game`);
      io.to(room.id).emit("player_joined", { players: publicPlayers(room) });
      await sendGameInfo(room);
    }
  });

  socket.on("set_game_mode", (gameId: unknown, mode: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    if (mode !== "elimination" && mode !== "conquest") return;
    if (!room.game.isStarted()) {
      room.game.setGameMode(mode);
      io.to(room.id).emit("game_mode_changed", mode);
    }
  });

  socket.on("set_game_options", (gameId: unknown, options: any) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    if (room.game.isStarted() || !options || typeof options !== "object") return;
    const sizes = ["tiny", "small", "medium", "large"];
    const densities = ["none", "low", "medium", "high"];
    const clean: any = {};
    if (sizes.includes(options.boardSize)) clean.boardSize = options.boardSize;
    for (const key of ["cityDensity", "mountainDensity", "towerDensity"]) {
      if (densities.includes(options[key])) clean[key] = options[key];
    }
    if (
      typeof options.swampDensity === "number" &&
      options.swampDensity >= 0 &&
      options.swampDensity <= 100
    ) {
      clean.swampDensity = Math.round(options.swampDensity);
    }
    room.game.setGameOptions(clean);
    io.to(room.id).emit("game_options_changed", room.game.getGameOptions());
    room.game.ensurePreviewReady();
    socket.emit("preview_state", { mapData: room.game.getMapData() });
  });

  socket.on("request_preview", (gameId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    if (!room.game.isStarted()) {
      // Pre-game host preview only; the board is regenerated at start, so
      // this cannot leak the played map.
      room.game.ensurePreviewReady();
      socket.emit("preview_state", { mapData: room.game.getMapData() });
    }
  });

  socket.on("set_open_spectating", async (gameId: unknown, open: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    room.openSpectating = open === true;
    systemMessage(
      room.id,
      room.openSpectating
        ? "Open spectating is on: spectators can see the whole map."
        : "Open spectating is off: spectators see through the fog."
    );
    await sendGameInfo(room);
    await broadcastViews(room);
  });

  socket.on("set_force_start", async (gameId: unknown, force: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket) || force !== true) {
      return;
    }
    if (room.game.getState().players.length < 2) {
      socket.emit("game_start_error", "Need at least 2 players to start the game");
      return;
    }
    await startGame(room);
  });

  socket.on("chat_message", (data: any) => {
    const room = roomOf();
    if (!room || !data || data.gameId !== room.id) return;
    if (!chatLimiter.allow(socket.id)) return;
    const message = sanitizeChat(data.message);
    if (!message || !socket.data.username) return;
    io.to(room.id).emit("chat_message", {
      username: socket.data.username,
      message,
      playerIndex: socket.data.playerIndex ?? -1,
      timestamp: new Date().toISOString(),
    });
  });

  socket.on("attack", async (from: unknown, to: unknown) => {
    const room = roomOf();
    if (!room || socket.data.isViewer || socket.data.playerIndex < 0) return;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return;
    if (!attackLimiter.allow(socket.id)) return;
    const result = room.game.attack(
      socket.data.playerIndex,
      from as number,
      to as number
    );
    for (const event of result.events) systemMessage(room.id, event);
    socket.emit("attack_result", {
      from,
      to,
      success: result.success,
      attackInfo: result.attackInfo,
    });
    if (result.attackInfo?.capitalCaptured !== undefined) {
      room.eliminations.set(
        socket.data.playerIndex,
        (room.eliminations.get(socket.data.playerIndex) || 0) + 1
      );
      const captured = [...io.sockets.sockets.values()].find(
        (s) =>
          playerRooms.get(s.id) === room.id &&
          s.data.playerIndex === result.attackInfo!.capitalCaptured
      );
      captured?.emit("capitalCaptured");
    }
    if (room.game.isEnded() && room.updateTimer) {
      // finishGame runs on the next update tick.
    }
  });

  socket.on("invite_bot", async (gameId: unknown, botTypeRaw: unknown) => {
    const room = roomOf();
    const botType = validateBotType(botTypeRaw);
    if (!room || room.id !== gameId || !botType) {
      socket.emit("bot_invite_error", "Invalid bot invite");
      return;
    }
    if (!isHost(room, socket)) {
      socket.emit("bot_invite_error", "Only the host can invite bots");
      return;
    }
    if (room.game.isStarted()) {
      socket.emit("bot_invite_error", "Game already started");
      return;
    }
    if (room.game.getState().players.length >= MAX_PLAYERS) {
      socket.emit("bot_invite_error", "Room is full (8 players)");
      return;
    }
    const result = botManager.inviteBot(botType, room.id);
    socket.emit("bot_invite_result", result);
    await sendGameInfo(room);
  });

  socket.on("end_bot_game", (gameId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || !isHost(room, socket)) return;
    if (!room.game.isStarted() || room.game.isEnded()) return;
    const humans = room.game
      .getState()
      .players.filter((p) => !p.isBot && !p.eliminated);
    if (humans.length > 0) {
      socket.emit("end_game_error", "Cannot end game while human players are active");
      return;
    }
    room.game.endGame(-1);
  });

  socket.on("abandon_game", async (gameId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId || socket.data.playerIndex < 0) return;
    const player = room.game
      .getState()
      .players.find((p) => p.index === socket.data.playerIndex);
    if (!player || player.eliminated) return;
    room.game.markEliminated(player.index);
    systemMessage(room.id, `${player.username} abandoned the game`);
    socket.data.playerIndex = -1;
    socket.data.isViewer = true;
    io.to(room.id).emit("player_joined", { players: publicPlayers(room) });
    await sendGameInfo(room);
  });

  socket.on("leave_game", async (gameId: unknown) => {
    const room = roomOf();
    if (!room || room.id !== gameId) return;
    if (!room.game.isStarted() && socket.data.userId) {
      const wasHost = isHost(room, socket);
      if (room.game.removePlayer(socket.data.userId)) {
        room.seatTokens.delete(socket.data.userId);
        systemMessage(room.id, `${socket.data.username} left the game`);
        socket.data.playerIndex = -1;
        socket.data.isViewer = true;
        if (wasHost) room.hostSocketId = null;
        io.to(room.id).emit("player_joined", { players: publicPlayers(room) });
        await promoteHost(room);
        await sendGameInfo(room);
      }
    }
  });

  async function promoteHost(room: Room) {
    if (room.hostSocketId) {
      const host = io.sockets.sockets.get(room.hostSocketId);
      if (host && host.connected) return;
      room.hostSocketId = null;
    }
    const sockets = await io.in(room.id).fetchSockets();
    const candidate = sockets.find(
      (s) => s.data.playerIndex >= 0 && !s.data.isBotSeat
    );
    if (candidate) {
      room.hostSocketId = candidate.id;
      systemMessage(room.id, `${candidate.data.username} is now the host`);
    }
  }

  socket.on("disconnect", async () => {
    const room = roomOf();
    playerRooms.delete(socket.id);
    if (!room) return;
    room.lastActivity = Date.now();
    const userId: string | undefined = socket.data.userId;

    if (!room.game.isStarted()) {
      if (userId && socket.data.playerIndex >= 0) {
        if (socket.data.isBotSeat) {
          const type = validateBotType(
            String(socket.data.username || "")
              .replace(/ \(BOT\)$/, "")
              .toLowerCase()
          );
          if (type && botManager.hasBot(type, room.id)) {
            botManager.removeBot(type, room.id);
          }
        }
        room.game.removePlayer(userId);
        room.seatTokens.delete(userId);
        systemMessage(room.id, `${socket.data.username} disconnected`);
        io.to(room.id).emit("player_joined", { players: publicPlayers(room) });
      }
      if (isHost(room, socket)) room.hostSocketId = null;
      await promoteHost(room);
      await sendGameInfo(room);
      return;
    }

    // Started game: reconnect grace instead of instant elimination.
    if (userId && socket.data.playerIndex >= 0 && !room.game.isEnded()) {
      const playerIndex = socket.data.playerIndex;
      const player = room.game
        .getState()
        .players.find((p) => p.index === playerIndex);
      if (player && !player.eliminated) {
        systemMessage(
          room.id,
          `${player.username} disconnected. They have ${Math.round(
            RECONNECT_GRACE_MS / 1000
          )} seconds to reconnect.`
        );
        const timer = setTimeout(async () => {
          room.graceTimers.delete(userId);
          const still = room.game
            .getState()
            .players.find((p) => p.index === playerIndex);
          if (still && !still.eliminated && !room.game.isEnded()) {
            room.game.markEliminated(playerIndex);
            systemMessage(room.id, `${still.username} did not reconnect`);
            io.to(room.id).emit("player_joined", {
              players: publicPlayers(room),
            });
            await sendGameInfo(room);
          }
        }, RECONNECT_GRACE_MS);
        timer.unref();
        room.graceTimers.set(userId, timer);
      }
    }
    if (isHost(room, socket)) {
      room.hostSocketId = null;
      await promoteHost(room);
      await sendGameInfo(room);
    }
  });
});

const PORT = Number(process.env.PORT || 5173);
if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Fog of War server running on port ${PORT}`);
  });
}

export { app, server, io, rooms };
