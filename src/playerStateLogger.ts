// Player State Logger - Tracks player lifecycle for debugging state mismatches
// Enable with DEBUG_PLAYER_STATE=true environment variable

const DEBUG_ENABLED = process.env.DEBUG_PLAYER_STATE === 'true';

interface PlayerStateLog {
  timestamp: string;
  event: string;
  gameId: string;
  socketId?: string;
  userId?: string;
  username?: string;
  playerIndex?: number;
  data?: any;
}

export function logPlayerState(
  event: string,
  gameId: string,
  context: {
    socketId?: string;
    userId?: string;
    username?: string;
    playerIndex?: number;
  },
  data?: any
) {
  if (!DEBUG_ENABLED) return;

  const log: PlayerStateLog = {
    timestamp: new Date().toISOString(),
    event,
    gameId,
    ...context,
    ...(data && { data })
  };

  console.log(`[PLAYER_STATE] ${JSON.stringify(log)}`);
}

export function logPlayerRoster(event: string, gameId: string, players: any[], sockets?: any[]) {
  if (!DEBUG_ENABLED) return;

  const roster = players.map((p, idx) => ({
    index: idx,
    id: p.id,
    username: p.username,
    isBot: p.isBot,
    eliminated: p.eliminated,
    socketId: sockets?.find(s => s.data.userId === p.id)?.id
  }));

  console.log(`[PLAYER_STATE] ${JSON.stringify({
    timestamp: new Date().toISOString(),
    event,
    gameId,
    playerCount: players.length,
    roster
  })}`);
}
