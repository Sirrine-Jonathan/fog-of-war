# Conquest Mode Implementation

## Overview
Added two game modes to the fog-of-war game:
1. **Elimination Mode** (default): Players are eliminated when their capital is captured
2. **Conquest Mode**: Players remain in the game until all their territory is taken

## Changes Made

### Backend (TypeScript)

#### `src/types.ts`
- Added `GameMode` type: `'elimination' | 'conquest'`
- Added `gameMode: GameMode` field to `GameState` interface

#### `src/game.ts`
- Updated `Game` constructor to accept optional `gameMode` parameter (defaults to `'elimination'`)
- Updated `initializeGame()` to accept and store `gameMode`
- Modified capital capture logic:
  - **Elimination mode**: Capturing capital eliminates player (existing behavior)
  - **Conquest mode**: Capital is treated like any other tile, player loses capital but stays in game
- Added conquest mode victory check: Game ends when only one player has territory
- Added `setGameMode(mode)` method: Allows changing mode before game starts
- Added `getGameMode()` method: Returns current game mode
- Fixed `reset()` method to preserve game mode between games

#### `src/server.ts`
- Added `set_game_mode` socket event handler: Host can change mode before game starts
- Emits `game_mode_changed` event to all players when mode changes
- Game mode is included in game state sent to clients

### Frontend (HTML/JavaScript)

#### `public/game.html`
- Added "Game Options" section in Options tab
- Added game mode dropdown with two options:
  - Elimination (Capital Capture)
  - Conquest (Total Territory)
- Added explanatory text for each mode
- Dropdown is disabled during active games

#### `public/game.js`
- Added `changeGameMode()` function: Emits mode change to server
- Added `game_mode_changed` socket listener: Updates UI when mode changes
- Updated `game_update` handler: Sets game mode in UI when received
- Updated `game_start` handler: Disables game mode select during game
- Updated `handleGameEnd()`: Re-enables game mode select after game ends

## Game Mode Behavior

### Elimination Mode (Default)
- When a player's capital is captured, they are eliminated
- Their territory becomes "ghost territory" (neutral with half armies)
- Game ends when only one player remains
- This is the original game behavior

### Conquest Mode
- Capitals function like city tiles
- Players can lose their capital but remain in game
- Players can recapture their capital or capture other capitals
- Game ends when one player owns all territory
- No ghost territories (players aren't eliminated, just lose tiles)

## UI/UX
- Game mode can be changed in the Options tab
- Only the host can change the game mode
- Mode can only be changed before game starts or between games
- Current mode is visible to all players in the lobby
- Mode persists between games in the same room

## Testing Recommendations
1. Test elimination mode still works as before
2. Test conquest mode allows capital recapture
3. Test conquest mode victory condition (all territory taken)
4. Test mode switching between games
5. Test that non-hosts cannot change mode
6. Test that mode cannot be changed during active game
