# Player State Logging

Dedicated logging system for tracking player lifecycle and debugging state mismatches.

## Enable Server Logs

```bash
DEBUG_PLAYER_STATE=true npm start
```

## Filter Client Logs (Browser DevTools)

In the Console filter box, enter:
```
[PLAYER_STATE]
```

## Events Logged

### Server Events
- `PLAYER_JOINED_LOBBY` - Player joins game lobby
- `GAME_START` - Complete roster when game starts
- `GAME_END_BEFORE_RESET` - Final player state before reset
- `PLAYER_REJOINED_AFTER_RESET` - Player auto-rejoined after game end
- `GAME_RESET_COMPLETE` - Complete roster after reset
- `PLAYER_JOINED_EVENT_SENT` - When server sends player_joined to client

### Client Events
- `GAME_START_RECEIVED` - Client receives game_start
- `PLAYER_JOINED_RECEIVED` - Client receives player_joined with roster
- `PLAYER_INDEX_RESTORED` - Client's playerIndex updated by server
- `GAME_END_CLIENT` - Client handles game end

## Log Format

All logs are JSON for easy parsing:

```json
{
  "timestamp": "2025-11-28T07:00:00.000Z",
  "event": "PLAYER_JOINED_LOBBY",
  "gameId": "testgame",
  "socketId": "abc123",
  "userId": "human_123",
  "username": "Player1",
  "playerIndex": 0,
  "data": { "isBot": false, "gameStarted": false }
}
```

## Debugging State Mismatches

1. Enable server logs: `DEBUG_PLAYER_STATE=true npm start`
2. Filter client logs: `[PLAYER_STATE]` in DevTools
3. Play through a complete game cycle
4. Compare server roster logs with client playerIndex logs
5. Look for mismatches at:
   - Game start (does client playerIndex match server roster?)
   - Game end (are all players accounted for?)
   - Game reset (does auto-rejoin assign correct indices?)

## Example: Finding Mismatch

**Server log (GAME_RESET_COMPLETE):**
```json
{
  "event": "GAME_RESET_COMPLETE",
  "roster": [
    { "index": 0, "username": "Alice", "socketId": "socket1" },
    { "index": 1, "username": "Bob", "socketId": "socket2" }
  ]
}
```

**Client log (PLAYER_INDEX_RESTORED):**
```json
{
  "event": "PLAYER_INDEX_RESTORED",
  "username": "Alice",
  "newPlayerIndex": 1  // ❌ MISMATCH! Should be 0
}
```

This shows Alice's client thinks she's player 1, but server has her as player 0.
