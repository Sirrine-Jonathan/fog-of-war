import {
  GameState,
  TILE_EMPTY,
  TILE_FOG,
  TILE_MOUNTAIN,
  TILE_LOOKOUT_TOWER,
  TILE_CITY,
  TILE_STRONGHOLD,
  TILE_SWAMP,
} from "./types";

/**
 * Server-side fog of war.
 *
 * A player (human or bot) only ever receives:
 *  - tiles they currently see: own territory, the 8 tiles around each owned
 *    tile, radius 5 around an owned lookout tower, radius 3 around an owned
 *    stronghold;
 *  - remembered static features of tiles they have seen before (mountain,
 *    city, tower, stronghold, swamp) with no army counts and no owner;
 *  - stronghold locations (public landmarks) with owner/defense hidden
 *    unless currently visible;
 *  - their own capital, plus enemy capitals currently visible or previously
 *    discovered while visible.
 * Everything else is sent as TILE_FOG with zero armies. Spectators get the
 * same treatment with no seat (all fog plus public landmarks) unless the
 * room host has opted into open spectating.
 */

export interface PlayerMemory {
  discovered: Set<number>;
  discoveredCapitals: Set<number>;
}

export function newPlayerMemory(): PlayerMemory {
  return { discovered: new Set(), discoveredCapitals: new Set() };
}

const STATIC_FEATURES = new Set([
  TILE_MOUNTAIN,
  TILE_LOOKOUT_TOWER,
  TILE_CITY,
  TILE_STRONGHOLD,
  TILE_SWAMP,
]);

function addRadius(
  visible: Set<number>,
  center: number,
  radius: number,
  width: number,
  height: number
): void {
  const cx = center % width;
  const cy = Math.floor(center / width);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.sqrt(dx * dx + dy * dy) > radius) continue;
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || x >= width || y < 0 || y >= height) continue;
      visible.add(y * width + x);
    }
  }
}

export function computeVisibleTiles(
  state: GameState,
  playerIndex: number
): Set<number> {
  const visible = new Set<number>();
  if (playerIndex < 0) return visible;
  const { width, height, terrain, lookoutTowers, strongholds } = state;
  const towerSet = new Set(lookoutTowers);
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== playerIndex) continue;
    visible.add(i);
    // 8-directional adjacency
    const x = i % width;
    const y = Math.floor(i / width);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        visible.add(ny * width + nx);
      }
    }
    if (towerSet.has(i)) addRadius(visible, i, 5, width, height);
  }
  for (const sh of strongholds) {
    if (sh.owner === playerIndex) {
      addRadius(visible, sh.tiles[0], 3, width, height);
    }
  }
  return visible;
}

export interface FilteredView {
  mapData: number[];
  capitals: number[];
  cities: number[];
  lookoutTowers: number[];
  visibleCount: number;
}

/**
 * Build the wire payload for one seat. `playerIndex` -1 means spectator.
 * `openSpectating` only applies to spectators. `memory` is mutated to
 * record newly discovered tiles/capitals for players.
 */
export function buildFilteredView(
  state: GameState,
  playerIndex: number,
  memory: PlayerMemory,
  openSpectating = false
): FilteredView {
  const size = state.width * state.height;
  const fullAccess = openSpectating && playerIndex < 0;
  const visible = fullAccess
    ? new Set(Array.from({ length: size }, (_, i) => i))
    : computeVisibleTiles(state, playerIndex);

  if (playerIndex >= 0) {
    for (const tile of visible) memory.discovered.add(tile);
    state.capitals.forEach((pos, idx) => {
      if (idx !== playerIndex && pos >= 0 && visible.has(pos)) {
        memory.discoveredCapitals.add(pos);
      }
    });
  }

  const armies = new Array(size).fill(0);
  const terrain = new Array(size).fill(TILE_FOG);
  const towerDefense = new Array(size).fill(0);
  const ghostTerrain = new Array(size).fill(TILE_EMPTY);

  for (let i = 0; i < size; i++) {
    if (visible.has(i)) {
      terrain[i] = state.terrain[i];
      armies[i] = state.armies[i];
      towerDefense[i] = state.towerDefense[i];
      ghostTerrain[i] = state.ghostTerrain[i];
    } else if (playerIndex >= 0 && memory.discovered.has(i)) {
      // Remembered static feature only: no owner, no armies.
      terrain[i] = STATIC_FEATURES.has(state.terrain[i])
        ? state.terrain[i]
        : TILE_EMPTY;
      if (state.cities.includes(i)) terrain[i] = TILE_CITY;
      if (state.lookoutTowers.includes(i) && state.terrain[i] < 0) {
        terrain[i] = TILE_LOOKOUT_TOWER;
      }
    }
  }

  // Stronghold locations are public landmarks; owner/defense are not.
  const strongholdData: number[] = [state.strongholds.length];
  for (const sh of state.strongholds) {
    const seen = sh.tiles.some((t) => visible.has(t));
    for (const t of sh.tiles) {
      if (!visible.has(t) && terrain[t] === TILE_FOG) {
        terrain[t] = TILE_STRONGHOLD;
      }
    }
    strongholdData.push(
      ...sh.tiles,
      seen || fullAccess ? sh.owner : -1,
      seen || fullAccess ? sh.defense : 0
    );
  }

  // Swamp regions only where seen/remembered.
  const swampData: number[] = [];
  let swampRegions = 0;
  for (const region of state.swamps) {
    const known = region.filter(
      (t) => visible.has(t) || (playerIndex >= 0 && memory.discovered.has(t))
    );
    if (known.length > 0) {
      swampRegions++;
      swampData.push(known.length, ...known);
    }
  }

  const cities = state.cities.filter(
    (c) =>
      visible.has(c) ||
      fullAccess ||
      (playerIndex >= 0 && memory.discovered.has(c))
  );
  const lookoutTowers = state.lookoutTowers.filter(
    (t) =>
      visible.has(t) ||
      fullAccess ||
      (playerIndex >= 0 && memory.discovered.has(t))
  );

  const capitals = state.capitals.map((pos, idx) => {
    if (pos < 0) return -1;
    if (fullAccess) return pos;
    if (idx === playerIndex) return pos;
    if (visible.has(pos)) return pos;
    if (playerIndex >= 0 && memory.discoveredCapitals.has(pos)) return pos;
    return -1;
  });

  const mapData = [
    state.width,
    state.height,
    cities.length,
    ...cities,
    lookoutTowers.length,
    ...lookoutTowers,
    ...strongholdData,
    swampRegions,
    ...swampData,
    ...armies,
    ...terrain,
    ...towerDefense,
    ...ghostTerrain,
  ];

  return {
    mapData,
    capitals,
    cities,
    lookoutTowers,
    visibleCount: visible.size,
  };
}
