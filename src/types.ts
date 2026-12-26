export type GameMode = "elimination" | "conquest";
export type BoardSize = "tiny" | "small" | "medium" | "large";
export type Density = "none" | "low" | "medium" | "high";

export interface GameOptions {
  boardSize: BoardSize;
  cityDensity: Density;
  mountainDensity: Density;
  towerDensity: Density;
  swampDensity: number; // 0-100 percentage
}

export interface Player {
  id: string;
  username: string;
  index: number;
  isBot: boolean;
  eliminated?: boolean;
  eliminationStats?: {
    territories: number;
    armies: number;
  };
}

export interface Stronghold {
  tiles: [number, number, number, number]; // 4 tile positions in reading order (top-left, top-right, bottom-left, bottom-right)
  owner: number; // -1 if not fully captured, player index if owned
  defense: number; // Shared defense pool for all 4 tiles
}

export interface GameState {
  width: number;
  height: number;
  armies: number[];
  terrain: number[];
  ghostTerrain: number[]; // Tracks eliminated player territories
  capitals: number[];
  cities: number[];
  lookoutTowers: number[];
  towerDefense: number[];
  strongholds: Stronghold[];
  swamps: number[][]; // Array of swamp regions, each region is array of tile positions
  swampDrains: Array<{ tile: number; player: number }>; // Recent swamp drains for visual feedback
  turn: number;
  players: Player[];
  gameStarted: boolean;
  gameEnded: boolean;
  winner?: number;
  gameMode: GameMode;
  options: GameOptions;
}

export const TILE_EMPTY = -1;
export const TILE_MOUNTAIN = -2;
export const TILE_FOG = -3;
export const TILE_FOG_OBSTACLE = -4;
export const TILE_LOOKOUT_TOWER = -5;
export const TILE_CITY = -6;
export const TILE_STRONGHOLD = -7;
export const TILE_SWAMP = -8;
