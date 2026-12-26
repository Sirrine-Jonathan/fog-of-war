import { io as clientIo, Socket } from "socket.io-client";

process.env.PORT = "5199";
const BASE = "http://localhost:5199";

let serverMod: any;
const sockets: Socket[] = [];

function connect(): Socket {
  const s = clientIo(BASE, { transports: ["websocket"], forceNew: true });
  sockets.push(s);
  return s;
}

function waitFor(socket: Socket, event: string, timeout = 8000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timeout waiting for ${event}`)),
      timeout
    );
    socket.once(event, (data: any) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function join(socket: Socket, room: string, userId: string, name: string) {
  if (!socket.connected) await waitFor(socket, "connect");
  socket.emit("set_username", userId, name);
  const joined = waitFor(socket, "joined_as_player");
  socket.emit("join_private", room, userId);
  return joined;
}

beforeAll(async () => {
  serverMod = await import("./server");
  await new Promise<void>((resolve) =>
    serverMod.server.listen(5199, resolve)
  );
});

afterAll(async () => {
  for (const s of sockets) s.disconnect();
  serverMod.io.close();
  await new Promise<void>((resolve) => serverMod.server.close(() => resolve()));
});

describe("server integration", () => {
  it("health and config endpoints respond", async () => {
    const health = await (await fetch(`${BASE}/healthz`)).json();
    expect(health.ok).toBe(true);
    const config = await (await fetch(`${BASE}/api/config`)).json();
    expect(config.posthogKey).toBeNull();
  });

  it("two clients join, host starts, views are fog-filtered, chat is inert text", async () => {
    const room = `itest-${Date.now()}`;
    const a = connect();
    const b = connect();
    const ja = await join(a, room, "user_a1", "Alice");
    const jb = await join(b, room, "user_b1", "Bob");
    expect(ja.playerIndex).toBe(0);
    expect(jb.playerIndex).toBe(1);
    expect(typeof ja.reconnectToken).toBe("string");

    // Non-host cannot invite bots or start.
    const inviteError = waitFor(b, "bot_invite_error");
    b.emit("invite_bot", room, "blob");
    expect(await inviteError).toMatch(/host/i);

    const startA = waitFor(a, "game_start");
    const updateA = waitFor(a, "game_update");
    const updateB = waitFor(b, "game_update");
    a.emit("set_force_start", room, true);
    await startA;
    const [ua, ub] = await Promise.all([updateA, updateB]);
    // Fog: most tiles hidden, enemy capital not revealed.
    const map = ua.map_diff.slice(2);
    expect(map.length).toBeGreaterThan(900);
    expect(ua.capitals[0]).toBeGreaterThanOrEqual(0);
    expect(ub.capitals[1]).toBeGreaterThanOrEqual(0);
    if (Math.abs(ua.capitals[0] - ub.capitals[1]) > 0) {
      // capitals are far apart on a fresh map; neither sees the other's
      const dist =
        Math.abs((ua.capitals[0] % 30) - (ub.capitals[1] % 30)) +
        Math.abs(Math.floor(ua.capitals[0] / 30) - Math.floor(ub.capitals[1] / 30));
      if (dist > 12) {
        expect(ua.capitals[1]).toBe(-1);
        expect(ub.capitals[0]).toBe(-1);
      }
    }

    // Chat markup is broadcast as data with the socket-bound username.
    const chat = waitFor(b, "chat_message");
    a.emit("chat_message", {
      gameId: room,
      message: "<img src=x onerror=alert(1)>",
      username: "ForgedName",
    });
    // Skip system messages until Alice's arrives.
    let msg = await chat;
    while (msg.isSystem) msg = await waitFor(b, "chat_message");
    expect(msg.username).toBe("Alice");
    expect(msg.message).toContain("<img");

    // Abandon uses socket identity; Bob cannot abandon Alice.
    b.emit("abandon_game", room, "user_a1");
    await new Promise((r) => setTimeout(r, 300));
    const roomState = serverMod.rooms.get(room);
    expect(roomState.game.getState().players[0].eliminated).toBeFalsy();
  });

  it("reconnect requires the seat token", async () => {
    const room = `itest-re-${Date.now()}`;
    const a = connect();
    const b = connect();
    const ja = await join(a, room, "user_a2", "Carol");
    await join(b, room, "user_b2", "Dave");
    const started = waitFor(a, "game_start");
    a.emit("set_force_start", room, true);
    await started;

    const impostor = connect();
    if (!impostor.connected) await waitFor(impostor, "connect");
    impostor.emit("set_username", "user_a2", "Carol");
    const err = waitFor(impostor, "join_error");
    impostor.emit("join_private", room, "user_a2");
    expect((await err).reason).toBe("seat_taken");

    a.disconnect();
    await new Promise((r) => setTimeout(r, 300));
    const back = connect();
    if (!back.connected) await waitFor(back, "connect");
    back.emit("set_username", "user_a2", "Carol");
    const rejoined = waitFor(back, "joined_as_player");
    back.emit("join_private", room, "user_a2", ja.reconnectToken);
    expect((await rejoined).playerIndex).toBe(0);
    // Grace timer cleared: player not eliminated.
    const roomState = serverMod.rooms.get(room);
    expect(roomState.game.getState().players[0].eliminated).toBeFalsy();
  });

  it("account register, me, delete over HTTP with CSRF", async () => {
    const email = `test-${Date.now()}@example.com`;
    const reg = await fetch(`${BASE}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "correct horse battery",
        displayName: "Tester",
      }),
    });
    expect(reg.status).toBe(201);
    const cookies = reg.headers.get("set-cookie") || "";
    expect(cookies).toContain("fog_session=");
    expect(cookies).toContain("HttpOnly");
    const csrf = cookies.match(/fog_csrf=([^;]+)/)![1];
    const cookieHeader = cookies
      .split(/,(?=\s*fog_)/)
      .map((c) => c.split(";")[0].trim())
      .join("; ");
    const me = await (
      await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookieHeader } })
    ).json();
    expect(me.account.email).toBe(email);
    expect(me.stats.games).toBe(0);

    const noCsrf = await fetch(`${BASE}/api/auth/account`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader },
    });
    expect(noCsrf.status).toBe(403);
    const del = await fetch(`${BASE}/api/auth/account`, {
      method: "DELETE",
      headers: { Cookie: cookieHeader, "X-CSRF-Token": csrf },
    });
    expect(del.status).toBe(200);
    const meAfter = await fetch(`${BASE}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    expect(meAfter.status).toBe(401);
  });

  it("ads default off, show for guests when enabled, hide for remove_ads accounts", async () => {
    const prevAds = process.env.ADS_ENABLED;
    const prevDev = process.env.FOG_DEV_TOOLS;
    try {
      delete process.env.ADS_ENABLED;
      let ads = await (await fetch(`${BASE}/api/ads`)).json();
      expect(ads).toMatchObject({ enabled: false, showAds: false, removeAds: false });
      let config = await (await fetch(`${BASE}/api/config`)).json();
      expect(config.showAds).toBe(false);

      process.env.ADS_ENABLED = "true";
      ads = await (await fetch(`${BASE}/api/ads`)).json();
      expect(ads).toMatchObject({ enabled: true, showAds: true, removeAds: false });

      const email = `ads-${Date.now()}@example.com`;
      const reg = await fetch(`${BASE}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "correct horse battery", displayName: "Ads Tester" }),
      });
      expect(reg.status).toBe(201);
      expect((await reg.clone().json()).account.removeAds).toBe(false);
      const cookies = reg.headers.get("set-cookie") || "";
      const csrf = cookies.match(/fog_csrf=([^;]+)/)![1];
      const cookieHeader = cookies.split(/,(?=\s*fog_)/).map((c) => c.split(";")[0].trim()).join("; ");

      // Free signed-in account still sees slots.
      ads = await (await fetch(`${BASE}/api/ads`, { headers: { Cookie: cookieHeader } })).json();
      expect(ads.showAds).toBe(true);

      // Dev flag endpoint is off unless explicitly enabled locally.
      delete process.env.FOG_DEV_TOOLS;
      const denied = await fetch(`${BASE}/api/dev/remove-ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieHeader, "X-CSRF-Token": csrf },
        body: JSON.stringify({ removeAds: true }),
      });
      expect(denied.status).toBe(404);

      process.env.FOG_DEV_TOOLS = "true";
      const flipped = await fetch(`${BASE}/api/dev/remove-ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookieHeader, "X-CSRF-Token": csrf },
        body: JSON.stringify({ removeAds: true }),
      });
      expect(flipped.status).toBe(200);
      expect((await flipped.json()).ads.showAds).toBe(false);

      ads = await (await fetch(`${BASE}/api/ads`, { headers: { Cookie: cookieHeader } })).json();
      expect(ads).toMatchObject({ enabled: true, showAds: false, removeAds: true });
      const me = await (await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookieHeader } })).json();
      expect(me.account.removeAds).toBe(true);
      expect(me.ads.showAds).toBe(false);
    } finally {
      if (prevAds === undefined) delete process.env.ADS_ENABLED; else process.env.ADS_ENABLED = prevAds;
      if (prevDev === undefined) delete process.env.FOG_DEV_TOOLS; else process.env.FOG_DEV_TOOLS = prevDev;
    }
  });
});
