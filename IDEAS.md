# Fog of War - Enhancement Ideas

This document contains ideas for new features, mechanics, and special tiles to enhance the Fog of War gameplay experience.

---

## 🎯 Map Control Objectives

### Four Corners Dominance
Control all 4 corner regions to lift fog of war permanently.

**Mechanics:**
- Each corner is a 3x3 or 5x5 zone
- Visual indicator showing which corners are controlled by which player
- When a player controls all 4 corners, fog is lifted for them
- Creates multiple strategic objectives across the map
- Encourages expansion and prevents turtling

**Variants:**
- **Cardinal Points**: Control North/South/East/West edges (not just corners)
- **Center Control**: Hold the center 5x5 zone for X turns to win instantly
- **Ring of Power**: Control a ring of tiles around the map perimeter

---

## ⚔️ Stronghold System (Tile Groups) ✅ IMPLEMENTED

A cluster of 4 tiles in a square formation that provides massive bonuses when fully captured.

**Layout:**
```
[S] [S]
[S] [S]
```

**Mechanics:**
- Each tile has 30 defense individually
- When you capture all 4, they become a "Stronghold"
- **Bonus on Capture**: +100 armies distributed across all 4 tiles (25 each)
- **Ongoing Bonus**: Each tile gets +1 army every 4 turns (4 armies total per 4 turns)
- **Vision Bonus**: 3-tile vision radius from stronghold center when owned
- **Always Visible**: Fog doesn't render around strongholds for any player regardless of ownership - they can be targeted immediately
- **Visual Design**: One fortress drawn across all 4 tiles, each tile contains 1/4 of the drawing
- Multiple strongholds spawn on the map (2-4 depending on board size)
- Minimum 8 tiles from capitals, 6 tiles from each other

**Strategic Value:**
- Creates mini-objectives and epic battles
- High-value targets that require sustained effort
- Defensive positions once captured
- Losing any tile removes all bonuses (encourages defense)

---

## 🌊 Swamp/Hazard Tiles (Army Depletion) ⭐

Tiles that cost armies to maintain but provide defensive advantages.

**Mechanics:**
- Costs 1 army per turn to maintain control
- Provides defensive bonus: attackers lose 25% more armies when attacking
- Visual indication when armies are lost (floating "-1" like attack damage)
- Creates "no man's land" zones that are costly to hold
- Strategic for creating buffer zones or traps

**Advanced Variant:**
- Swamps can be **drained** by controlling adjacent tiles for 10+ turns
- Once drained, converts to normal territory
- Adds long-term strategic planning element

**Visual Design:**
- Dark green/brown coloring
- Bubbling or misty animation
- Clear "-1" popup when army is drained each turn

---

## 🌙 Day/Night Cycle ⭐

Environmental cycle that affects vision across the entire map.

**Mechanics:**
- Every 100 turns, day becomes night (or vice versa)
- **Night Phase**: Vision radius reduced by 1 tile for everyone
- **Night Phase**: Lookout towers become even more valuable
- **Day Phase**: Normal vision rules apply
- Visual indicator showing current phase and turns until next change

**Strategic Impact:**
- Adds timing element to attacks (strike during night for surprise)
- Makes lookout towers more valuable
- Creates natural "safe" and "dangerous" periods
- No learning curve - players see the effect immediately

**Visual Design:**
- Darker color palette during night
- Lighter/brighter during day
- Smooth transition animation
- Moon/sun icon in UI showing current phase

---

## 🎮 New Game Modes

### King of the Hill Mode
A special Crown Tile spawns that must be held to win.

**Mechanics:**
- Crown Tile spawns in center of map
- Hold it for 50 consecutive turns to win
- Crown provides massive vision (8-tile radius) but no defense
- Everyone can see who holds the crown (no fog on crown tile)
- Alternative win condition to elimination

### Domination Mode
Win by controlling a percentage of the map.

**Mechanics:**
- Win by controlling 60% of the map for 20 consecutive turns
- OR eliminate all capitals (classic win condition still available)
- Progress bar shows each player's territory percentage
- Encourages territorial expansion over capital sniping

### Relic Hunt Mode
Collect ancient relics scattered across the map.

**Mechanics:**
- 3-5 Ancient Relics spawn at random locations
- Collect all relics to win (OR eliminate all capitals)
- Relics are visible to everyone (no fog)
- Holding a relic grants +2 armies/turn but makes you a target
- Relics can be dropped/transferred by moving armies away from the tile

---

## 🎨 Creative Mechanics

### Supply Lines
Tiles must maintain connection to capital to generate armies.

**Mechanics:**
- Tiles must have a connected path to your capital to generate armies
- If cut off from capital, they stop producing (but don't lose armies)
- Creates vulnerability: enemies can "siege" your territory by cutting supply
- Adds strategic depth to expansion patterns
- Visual indicator showing connected vs disconnected territories

### Random Events
Periodic events that shake up the game state.

**Mechanics:**
- Triggers every 50 turns
- Random event from pool:
  - **Reinforcements**: Random player gets +20 armies at capital
  - **Fog Storm**: All vision reduced for 10 turns
  - **Uprising**: Random neutral city spawns with 50 defense
  - **Earthquake**: Random mountain disappears
- Adds unpredictability and comeback mechanics
- Notification system alerts all players

### Mercenary Camps
Neutral tiles that grant one-time abilities.

**Mechanics:**
- Neutral tiles with 20 defense
- When captured, grants a one-time use ability:
  - **Forced March**: Move armies 2 tiles instead of 1 (once)
  - **Ambush**: Next attack deals double damage
  - **Fortify**: Add +30 defense to any tile
- Becomes regular territory after ability is used
- Visual indicator showing available ability

---

## 🗼 Additional Special Tiles

### Bridges / Chokepoints
Narrow passages between impassable terrain.

**Mechanics:**
- Only 1 tile wide, creating natural defensive positions
- Bonus defense: +10 armies when defending
- Forces players to commit to specific attack routes
- Spawns between mountain ranges

### Power Nodes / Mana Wells
Generate special resource for abilities.

**Mechanics:**
- Generate "power" resource separate from armies
- Power enables special abilities:
  - Teleport armies between owned tiles
  - Boost army generation temporarily
  - Create temporary vision of distant areas
- Limited uses per turn to prevent abuse

### Barracks / Training Grounds
Enhanced army generation.

**Mechanics:**
- Generate armies every 10 turns (vs 25 for regular tiles)
- Don't generate as fast as cities/capitals
- Can be upgraded by controlling multiple barracks
- 35 defense when neutral

### Spy Outposts
Temporary vision pulses.

**Mechanics:**
- Provide vision pulse every 20 turns
- Reveal large area briefly (like radar ping)
- Don't provide permanent vision like towers
- Lower defense than towers (15 instead of 25)
- Visual "pulse" animation when activating

### Armories / Weapon Caches
One-time army bonus.

**Mechanics:**
- Grant +20-30 armies immediately to capturing force
- Become regular territory after capture
- Creates high-value targets for early game rushes
- 25 defense when neutral

### Fortresses
Super-defensive positions.

**Mechanics:**
- 50-75 defense
- Generate armies slowly (every 50 turns)
- Provide moderate vision (3-tile radius)
- Combination of multiple benefits but very hard to capture

### Portals / Warp Gates
Instant army transfer between locations.

**Mechanics:**
- Come in pairs across the map
- Allow instant army transfer between connected portals
- Must control both ends to use
- Creates strategic shortcuts and flanking opportunities
- Visual connection line between active portals

### Cursed Ruins / Haunted Grounds
Risk/reward territory.

**Mechanics:**
- Drain 1 army every 5 turns if controlled
- Provide some benefit (vision, strategic position, etc.)
- Risk/reward decision: is the position worth the cost?
- Can be "cleansed" after holding for 50 turns

### Ancient Artifacts / Relics
Victory point system.

**Mechanics:**
- Capturing and holding artifacts grants points
- Alternative win condition: first to X points OR last capital standing
- Encourages aggressive expansion vs turtling
- Visible to all players

### Storm Towers / Weather Stations
Tactical vision manipulation.

**Mechanics:**
- Periodically create "fog storms" that blind nearby enemies
- Reduces enemy vision radius in affected area
- Doesn't affect owner's vision
- Creates tactical opportunities for surprise attacks

---

## 🕹️ Control & UX Enhancements

### Rally Points
Automated army movement system.

**Mechanics:**
- Right-click (or long-press mobile) to set rally point
- All armies from a tile automatically move toward rally point each turn
- Visual arrow showing rally direction
- Makes managing large territories easier
- Can be cancelled/changed at any time

### Army Splitting
Divide armies between tiles.

**Mechanics:**
- Hold Shift + click to split armies 50/50 between two tiles
- Ctrl + click for 75/25 split
- Useful for defensive positioning
- Visual indicator showing split ratio

### Ping System
Communication without chat.

**Mechanics:**
- Click a tile to place marker visible to all players for 5 seconds
- Different ping types: "Attack here!" or "Defend here!"
- Adds communication element
- Could enable diplomacy/alliances

---

## ⭐ Priority Recommendations

Based on low learning curve and visual clarity:

### Tier 1 (Implement First)
1. **Day/Night Cycle** - Zero learning curve, immediate visual feedback
2. **Swamp/Hazard Tiles** - Simple mechanic with clear visual indication

### Tier 2 (High Impact)
3. **Stronghold System** - Clear objectives, easy to understand
4. **Map Control Objectives** - Strategic depth without complexity

### Tier 3 (Advanced Features)
5. **Rally Points** - Quality of life improvement
6. **New Game Modes** - Variety for replayability

---

## Implementation Notes

### Visual Feedback Priorities
- Floating damage numbers for swamp drain
- Day/night color palette shifts
- Clear indicators for special tile states
- Animation for phase transitions

### Balance Considerations
- Swamp drain rate should be noticeable but not punishing
- Day/night cycle length should allow strategic planning
- Special tiles should create objectives without dominating strategy

### Testing Approach
- Start with one feature at a time
- Gather player feedback on balance
- Iterate on visual clarity
- Consider density/spawn rate adjustments
