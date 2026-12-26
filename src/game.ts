import {
  GameState,
  GameMode,
  GameOptions,
  BoardSize,
  Density,
  Player,
  Stronghold,
  TILE_EMPTY,
  TILE_MOUNTAIN,
  TILE_LOOKOUT_TOWER,
  TILE_CITY,
  TILE_STRONGHOLD,
  TILE_SWAMP,
} from "./types";

export class Game {
  private state: GameState;
  private gameInterval?: NodeJS.Timeout;
  private roomId: string;

  constructor(roomId: string, gameMode: GameMode = "elimination") {
    this.roomId = roomId;
    this.state = this.initializeGame(gameMode);
  }

  private getBoardDimensions(size: BoardSize): number {
    switch (size) {
      case "tiny":
        return 10;
      case "small":
        return 30;
      case "medium":
        return 40;
      case "large":
        return 50;
    }
  }

  private getDensityMultiplier(density: Density): number {
    switch (density) {
      case "none":
        return 0;
      case "low":
        return 1;
      case "medium":
        return 2.0;
      case "high":
        return 3;
    }
  }

  private wouldCreateIsolatedRegion(
    pos: number,
    terrain: number[],
    width: number,
    height: number
  ): boolean {
    // Quick check: if position is already a mountain, skip
    if (terrain[pos] === TILE_MOUNTAIN) return true;

    // Temporarily place the mountain
    terrain[pos] = TILE_MOUNTAIN;

    // Check if any adjacent non-mountain tile becomes unreachable
    const row = Math.floor(pos / width);
    const col = pos % width;

    const adjacent = [
      [row - 1, col],
      [row + 1, col],
      [row, col - 1],
      [row, col + 1],
    ];

    // Find adjacent non-mountain tiles
    const adjacentNonMountain: number[] = [];
    for (const [adjRow, adjCol] of adjacent) {
      if (adjRow < 0 || adjRow >= height || adjCol < 0 || adjCol >= width)
        continue;
      const adjPos = adjRow * width + adjCol;
      if (terrain[adjPos] !== TILE_MOUNTAIN) {
        adjacentNonMountain.push(adjPos);
      }
    }

    // If no adjacent non-mountain tiles, this mountain is fine
    if (adjacentNonMountain.length === 0) {
      terrain[pos] = TILE_EMPTY;
      return false;
    }

    // Check if all adjacent non-mountain tiles can reach each other
    // Start flood fill from first adjacent tile
    const reachable = new Set<number>();
    const queue: number[] = [adjacentNonMountain[0]];
    reachable.add(adjacentNonMountain[0]);

    let iterations = 0;
    const maxIterations = width * height; // Safety limit

    while (queue.length > 0 && iterations < maxIterations) {
      iterations++;
      const current = queue.shift()!;
      const currentRow = Math.floor(current / width);
      const currentCol = current % width;

      const neighbors = [
        [currentRow - 1, currentCol],
        [currentRow + 1, currentCol],
        [currentRow, currentCol - 1],
        [currentRow, currentCol + 1],
      ];

      for (const [nRow, nCol] of neighbors) {
        if (nRow < 0 || nRow >= height || nCol < 0 || nCol >= width) continue;

        const nPos = nRow * width + nCol;
        if (terrain[nPos] === TILE_MOUNTAIN || reachable.has(nPos)) continue;

        reachable.add(nPos);
        queue.push(nPos);
      }
    }

    // Restore original value
    terrain[pos] = TILE_EMPTY;

    // Check if all adjacent non-mountain tiles are reachable from each other
    for (const adjPos of adjacentNonMountain) {
      if (!reachable.has(adjPos)) {
        return true; // This tile would be isolated
      }
    }

    return false;
  }

  private initializeGame(gameMode: GameMode, options?: GameOptions): GameState {
    const gameOptions: GameOptions = options || {
      boardSize: "small",
      cityDensity: "medium",
      mountainDensity: "medium",
      towerDensity: "medium",
      swampDensity: 20, // 20% default
    };

    console.log(`🎮 initializeGame called with options:`, gameOptions);

    const width = this.getBoardDimensions(gameOptions.boardSize);
    const height = width;
    const size = width * height;

    console.log(`📐 Creating board: ${width}x${height} = ${size} tiles`);

    // Initialize empty map
    const armies = new Array(size).fill(0);
    const terrain = new Array(size).fill(TILE_EMPTY);

    // Add strategic mountains (avoid blocking paths) - do this FIRST
    const baseMountainPercent = 0.1;
    const mountainCount = Math.floor(
      size *
        baseMountainPercent *
        this.getDensityMultiplier(gameOptions.mountainDensity)
    );

    console.log(`⛰️  Attempting to place ${mountainCount} mountains...`);
    let placedMountains = 0;

    for (let i = 0; i < mountainCount; i++) {
      let pos;
      let attempts = 0;
      do {
        pos = Math.floor(Math.random() * size);
        attempts++;
      } while (
        attempts < 100 &&
        // Don't place if it would create an isolated region
        this.wouldCreateIsolatedRegion(pos, terrain, width, height)
      );

      if (attempts < 100) {
        terrain[pos] = TILE_MOUNTAIN;
        placedMountains++;
      }
    }

    console.log(`⛰️  Placed ${placedMountains} of ${mountainCount} mountains`);

    return {
      width,
      height,
      armies,
      terrain,
      ghostTerrain: new Array(size).fill(TILE_EMPTY),
      capitals: [],
      cities: [],
      lookoutTowers: [],
      towerDefense: new Array(size).fill(0),
      strongholds: [],
      swamps: [],
      swampDrains: [],
      turn: 0,
      players: [],
      gameStarted: false,
      gameEnded: false,
      gameMode,
      options: gameOptions,
    };
  }

  addPlayer(id: string, username: string, isBot: boolean = false): number {
    console.log(
      `🎮 addPlayer called: id=${id}, username=${username}, isBot=${isBot}`
    );
    console.log(
      `   Current game state: started=${this.state.gameStarted}, players=${this.state.players.length}`
    );

    if (this.state.gameStarted) {
      console.log(`❌ Cannot add player - game already started`);
      return -1;
    }

    if (this.state.players.length >= 8) {
      return -1;
    }

    if (this.state.players.some((p) => p.id === id)) {
      return -1;
    }

    const playerIndex = this.state.players.length;
    console.log(`   Assigning player index: ${playerIndex}`);

    this.state.players.push({ id, username, index: playerIndex, isBot });
    console.log(
      `   Player added to array, new length: ${this.state.players.length}`
    );

    // Place capital - this should always succeed with proper map size
    console.log(`   Finding position for capital...`);
    const capitalPos = this.findOptimalCapitalPosition();
    console.log(`   Capital position found: ${capitalPos}`);

    this.state.capitals[playerIndex] = capitalPos;
    this.state.terrain[capitalPos] = playerIndex;
    this.state.armies[capitalPos] = 1;

    console.log(
      `   Capital placed: capitals[${playerIndex}]=${capitalPos}, terrain[${capitalPos}]=${playerIndex}, armies[${capitalPos}]=1`
    );
    console.log(
      `   Final state: ${this.state.players.length} players, ${this.state.capitals.length} capitals`
    );

    return playerIndex;
  }

  removePlayer(playerId: string): boolean {
    if (this.state.gameStarted) return false; // Can't remove players after game starts

    const playerIndex = this.state.players.findIndex((p) => p.id === playerId);
    if (playerIndex === -1) return false;

    // Remove player's capital from map
    const capitalPos = this.state.capitals[playerIndex];
    if (capitalPos !== undefined) {
      this.state.terrain[capitalPos] = TILE_EMPTY;
      this.state.armies[capitalPos] = 0;
    }

    // Remove player and reindex
    this.state.players.splice(playerIndex, 1);
    this.state.capitals.splice(playerIndex, 1);

    // Reindex remaining players and their territories
    this.state.players.forEach((player, newIndex) => {
      player.index = newIndex;
    });

    // Update terrain indices
    for (let i = 0; i < this.state.terrain.length; i++) {
      if (this.state.terrain[i] > playerIndex) {
        this.state.terrain[i]--;
      }
    }

    return true;
  }

  getPlayers(): Player[] {
    return this.state.players;
  }

  private findOptimalCapitalPosition(): number {
    // Special testing layout: place capitals exactly 5 tiles apart
    if (this.roomId === "testing") {
      const existingCapitals = this.state.capitals.filter((pos) => pos >= 0);

      if (existingCapitals.length === 0) {
        // First capital: place in center-left area
        const centerRow = Math.floor(this.state.height / 2);
        const centerCol = Math.floor(this.state.width / 2) - 3;
        return centerRow * this.state.width + centerCol;
      } else if (existingCapitals.length === 1) {
        // Second capital: place exactly 5 tiles to the right
        const firstCapital = existingCapitals[0];
        const secondCapital = firstCapital + 5;

        // Validate position is within bounds and empty
        if (
          secondCapital < this.state.terrain.length &&
          this.state.terrain[secondCapital] === TILE_EMPTY
        ) {
          return secondCapital;
        }
      }

      // Fallback for additional players in testing mode
      return this.findEmptyPosition();
    }

    // Normal capital placement logic
    const width = this.state.width;
    const height = this.state.height;
    const minEdgeDistance = 3;
    const existingCapitals = this.state.capitals.filter((pos) => pos >= 0);

    // Calculate minimum distance based on number of players
    const getMinDistance = (playerCount: number): number => {
      if (playerCount <= 2) return Math.floor(Math.min(width, height) * 0.3);
      if (playerCount <= 4) return Math.floor(Math.min(width, height) * 0.2);
      return Math.floor(Math.min(width, height) * 0.15);
    };

    const minCapitalDistance = getMinDistance(existingCapitals.length + 1);

    let bestPosition = -1;
    let bestMinDistance = -1; // Track the minimum distance to nearest capital
    const maxAttempts = 2000; // Increased attempts for better placement

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const pos = Math.floor(Math.random() * (width * height));

      // Skip if position is not empty
      if (this.state.terrain[pos] !== TILE_EMPTY) continue;

      const { x, y } = this.positionToCoords(pos, width);

      // Check edge distance
      const edgeDistance = Math.min(x, y, width - 1 - x, height - 1 - y);
      if (edgeDistance < minEdgeDistance) continue;

      // Calculate minimum distance from all existing capitals
      let minDistanceFromCapitals = Infinity;

      for (const capitalPos of existingCapitals) {
        const distance = this.calculateDistance(pos, capitalPos);
        minDistanceFromCapitals = Math.min(minDistanceFromCapitals, distance);
      }

      // Skip if too close to any capital
      if (minDistanceFromCapitals < minCapitalDistance) continue;

      // Keep the position that maximizes the minimum distance to any capital
      if (minDistanceFromCapitals > bestMinDistance) {
        bestMinDistance = minDistanceFromCapitals;
        bestPosition = pos;
      }
    }

    // Fallback to original method if no optimal position found
    if (bestPosition === -1) {
      console.warn(
        "Could not find optimal capital position, falling back to random placement"
      );
      return this.findEmptyPosition();
    }

    return bestPosition;
  }

  private positionToCoords(
    pos: number,
    width: number
  ): { x: number; y: number } {
    return {
      x: pos % width,
      y: Math.floor(pos / width),
    };
  }

  private findEmptyPosition(): number {
    let pos;
    let attempts = 0;
    do {
      pos = Math.floor(Math.random() * this.state.armies.length);
      attempts++;
      if (attempts > 1000) {
        console.error("Could not find empty position after 1000 attempts");
        console.log(`   Map stats: ${this.state.armies.length} total tiles`);

        // Count terrain types
        const terrainCounts: { [key: number]: number } = {};
        this.state.terrain.forEach((t) => {
          terrainCounts[t] = (terrainCounts[t] || 0) + 1;
        });
        console.log(`   Terrain distribution:`, terrainCounts);

        // Return first empty position found
        for (let i = 0; i < this.state.terrain.length; i++) {
          if (this.state.terrain[i] === TILE_EMPTY) {
            console.log(
              `   Found empty position at ${i} after exhaustive search`
            );
            return i;
          }
        }
        throw new Error("No empty positions available on map!");
      }
    } while (this.state.terrain[pos] !== TILE_EMPTY);
    return pos;
  }

  startGame(): void {
    console.log(`🚀 startGame called`);
    console.log(`   Players before start: ${this.state.players.length}`);
    console.log(`   Capitals before start: ${this.state.capitals.length}`);

    // Regenerate board to prevent host preview advantage
    const currentPlayers = [...this.state.players];
    const currentMode = this.state.gameMode;
    const currentOptions = { ...this.state.options };

    this.state = this.initializeGame(currentMode, currentOptions);

    // Re-add players with new positions
    currentPlayers.forEach((player) => {
      this.addPlayer(player.id, player.username, player.isBot);
    });

    console.log(
      `   Board regenerated with ${this.state.players.length} players`
    );

    // Log all current capitals
    this.state.capitals.forEach((pos, index) => {
      console.log(
        `   Capital ${index}: position=${pos}, terrain[${pos}]=${this.state.terrain[pos]}, armies[${pos}]=${this.state.armies[pos]}`
      );
    });

    if (this.roomId === "testing") {
      this.createTestingLayout();
    } else {
      this.spawnCities();
      this.spawnLookoutTowers();
      this.spawnStrongholds();
      this.spawnSwamps();
    }

    this.state.gameStarted = true;

    console.log(`   Game started with ${this.state.players.length} players`);

    this.gameInterval = setInterval(() => {
      this.processTurn();
    }, 500); // 2 moves per second
  }

  private createTestingLayout(): void {
    console.log(`🧪 Creating testing layout for room: ${this.roomId}`);

    // Clear existing terrain (keep capitals)
    for (let i = 0; i < this.state.terrain.length; i++) {
      if (
        this.state.terrain[i] !== TILE_EMPTY &&
        !this.state.capitals.includes(i)
      ) {
        this.state.terrain[i] = TILE_EMPTY;
        this.state.armies[i] = 0;
      }
    }

    // Clear existing cities and towers
    this.state.cities = [];
    this.state.lookoutTowers = [];

    if (this.state.capitals.length >= 2) {
      const gen1 = this.state.capitals[0];
      const gen2 = this.state.capitals[1];

      // Calculate center point between capitals
      const gen1Row = Math.floor(gen1 / this.state.width);
      const gen1Col = gen1 % this.state.width;
      const gen2Row = Math.floor(gen2 / this.state.width);
      const gen2Col = gen2 % this.state.width;

      const centerRow = Math.floor((gen1Row + gen2Row) / 2);
      const centerCol = Math.floor((gen1Col + gen2Col) / 2);
      const centerPos = centerRow * this.state.width + centerCol;

      // Place towers 1 tile away from each capital
      const tower1 = gen1 + 2; // Right of gen1
      const tower2 = gen2 - 2; // Left of gen2

      // Place cities 1 tile away from each capital (different direction)
      const city1 = gen1 + this.state.width * 2; // Below gen1
      const city2 = gen2 - this.state.width * 2; // Above gen2

      // Place mountains 1 tile away from each capital (third direction)
      const mountain1 = gen1 - 2; // Left of gen1
      const mountain2 = gen2 + 2; // Right of gen2

      // Validate and place elements
      const elements = [
        { pos: city1, type: TILE_CITY, armies: 40, name: "City 1" },
        { pos: city2, type: TILE_CITY, armies: 40, name: "City 2" },
        { pos: tower1, type: TILE_LOOKOUT_TOWER, armies: 0, name: "Tower 1" },
        { pos: tower2, type: TILE_LOOKOUT_TOWER, armies: 0, name: "Tower 2" },
        { pos: mountain1, type: TILE_MOUNTAIN, armies: 0, name: "Mountain 1" },
        { pos: mountain2, type: TILE_MOUNTAIN, armies: 0, name: "Mountain 2" },
      ];

      elements.forEach((element) => {
        if (
          element.pos >= 0 &&
          element.pos < this.state.terrain.length &&
          this.state.terrain[element.pos] === TILE_EMPTY
        ) {
          this.state.terrain[element.pos] = element.type;
          this.state.armies[element.pos] = element.armies;

          if (element.type === TILE_CITY) {
            this.state.cities.push(element.pos);
          } else if (element.type === TILE_LOOKOUT_TOWER) {
            this.state.lookoutTowers.push(element.pos);
            this.state.towerDefense[element.pos] = 40;
          }

          console.log(`   ${element.name} placed at position ${element.pos}`);
        }
      });
    }

    console.log(
      `🧪 Testing layout complete: ${this.state.cities.length} cities, ${this.state.lookoutTowers.length} towers`
    );
  }

  private spawnCities(): void {
    // Use actual player count, or default to 1 for preview when no players joined
    const playerCount = this.state.players.length || 1;
    const baseCityCount = Math.max(1, Math.floor(playerCount * 6.0));
    const cityCount = Math.floor(
      baseCityCount * this.getDensityMultiplier(this.state.options.cityDensity)
    );
    const MIN_CITY_DISTANCE = 2; // Cities must be at least n tiles apart
    console.log(
      `🏙️  Spawning ${cityCount} cities with ${MIN_CITY_DISTANCE} tile separation...`
    );

    const placedCities: number[] = [];
    const maxAttempts = this.state.width * this.state.height;

    for (
      let attempt = 0;
      attempt < maxAttempts && placedCities.length < cityCount;
      attempt++
    ) {
      try {
        const pos = this.findEmptyPosition();

        // Check if this position conflicts with existing cities
        const conflicts = placedCities.some((existingPos) => {
          const distance = this.calculateDistance(pos, existingPos);
          return distance < MIN_CITY_DISTANCE;
        });

        if (!conflicts) {
          placedCities.push(pos);
          this.state.cities.push(pos);
          this.state.terrain[pos] = TILE_CITY;
          this.state.armies[pos] = 40;
          console.log(
            `   City ${placedCities.length} placed at position ${pos}`
          );
        }
      } catch (error) {
        console.warn(
          `   Could not find more valid city positions after ${attempt} attempts`
        );
        break;
      }
    }
    console.log(`   Cities spawned: ${this.state.cities.length}`);
  }

  private spawnLookoutTowers(): void {
    const MIN_TOWER_DISTANCE = 2;

    // Calculate target tower count based on board size and density
    const boardArea = this.state.width * this.state.height;
    const baseTowerCount = Math.floor(boardArea / 200); // ~1 tower per 200 tiles as baseline
    const towerCount = Math.floor(
      baseTowerCount *
        this.getDensityMultiplier(this.state.options.towerDensity)
    );

    console.log(
      `🗼 Spawning ${towerCount} lookout towers (${this.state.options.towerDensity} density) with ${MIN_TOWER_DISTANCE} tile separation...`
    );

    const placedTowers: number[] = [];
    const maxAttempts = this.state.width * this.state.height;

    for (
      let attempt = 0;
      attempt < maxAttempts && placedTowers.length < towerCount;
      attempt++
    ) {
      try {
        const pos = this.findEmptyPosition();

        // Check if this position conflicts with existing towers
        const conflicts = placedTowers.some((existingPos) => {
          const distance = this.calculateDistance(pos, existingPos);
          return distance < MIN_TOWER_DISTANCE;
        });

        if (!conflicts) {
          placedTowers.push(pos);
          this.state.lookoutTowers.push(pos);
          this.state.terrain[pos] = TILE_LOOKOUT_TOWER;
          this.state.towerDefense[pos] = 25;
          this.state.armies[pos] = 0;
          console.log(
            `   Tower ${placedTowers.length} placed at position ${pos}`
          );
        }
      } catch (error) {
        console.warn(
          `   Could not find more valid tower positions after ${attempt} attempts`
        );
        break;
      }
    }

    console.log(`   Towers spawned: ${this.state.lookoutTowers.length}`);

    // Final verification - check all capitals are still intact
    console.log(`🔍 Post-spawn verification:`);
    this.state.capitals.forEach((pos, index) => {
      if (pos >= 0) {
        console.log(
          `   Capital ${index}: position=${pos}, terrain[${pos}]=${this.state.terrain[pos]}, armies[${pos}]=${this.state.armies[pos]}`
        );
        if (this.state.terrain[pos] !== index) {
          console.error(
            `❌ Capital ${index} OVERWRITTEN! Expected terrain=${index}, got=${this.state.terrain[pos]}`
          );
        }
      }
    });
  }

  private spawnStrongholds(): void {
    const boardArea = this.state.width * this.state.height;
    const strongholdCount = Math.floor(boardArea / 400); // ~1 stronghold per 400 tiles
    const MIN_STRONGHOLD_DISTANCE = 6;
    const MIN_CAPITAL_DISTANCE = 8;

    console.log(`🏰 Spawning ${strongholdCount} strongholds...`);

    const placedStrongholds: number[][] = [];
    const maxAttempts = this.state.width * this.state.height;

    for (
      let attempt = 0;
      attempt < maxAttempts && placedStrongholds.length < strongholdCount;
      attempt++
    ) {
      // Find a valid top-left position for 2x2 stronghold
      const row = Math.floor(Math.random() * (this.state.height - 1));
      const col = Math.floor(Math.random() * (this.state.width - 1));
      const topLeft = row * this.state.width + col;
      const topRight = topLeft + 1;
      const bottomLeft = topLeft + this.state.width;
      const bottomRight = bottomLeft + 1;

      const tiles = [topLeft, topRight, bottomLeft, bottomRight];

      // Check all 4 tiles are empty
      if (!tiles.every((pos) => this.state.terrain[pos] === TILE_EMPTY)) {
        continue;
      }

      // Check distance from capitals
      const tooCloseToCapital = this.state.capitals.some((capitalPos) => {
        return tiles.some((tile) => {
          return (
            this.calculateDistance(tile, capitalPos) < MIN_CAPITAL_DISTANCE
          );
        });
      });

      if (tooCloseToCapital) continue;

      // Check distance from other strongholds
      const tooCloseToStronghold = placedStrongholds.some((existingTiles) => {
        return tiles.some((tile) => {
          return existingTiles.some((existingTile) => {
            return (
              this.calculateDistance(tile, existingTile) <
              MIN_STRONGHOLD_DISTANCE
            );
          });
        });
      });

      if (tooCloseToStronghold) continue;

      // Place stronghold - tiles start with 0 armies, defense is in stronghold object
      tiles.forEach((pos) => {
        this.state.terrain[pos] = TILE_STRONGHOLD;
        this.state.armies[pos] = 0;
      });

      this.state.strongholds.push({
        tiles: tiles as [number, number, number, number],
        owner: -1,
        defense: 120, // Shared defense pool for all 4 tiles
      });

      placedStrongholds.push(tiles);
      console.log(
        `   Stronghold ${
          placedStrongholds.length
        } placed at tiles: ${tiles.join(", ")}`
      );
    }

    console.log(`   Strongholds spawned: ${this.state.strongholds.length}`);
  }

  private spawnSwamps(): void {
    const percentage = this.state.options.swampDensity;
    if (percentage === 0) return;

    const MIN_CAPITAL_DISTANCE = 8;

    // Count all empty tiles
    let totalEmptyTiles = 0;
    for (let i = 0; i < this.state.terrain.length; i++) {
      if (this.state.terrain[i] === TILE_EMPTY) {
        totalEmptyTiles++;
      }
    }

    const targetSwampTiles = Math.floor(totalEmptyTiles * (percentage / 100));
    if (targetSwampTiles === 0) return;

    console.log(
      `🌊 Spawning swamps to cover ${percentage}% of empty territory (${targetSwampTiles} tiles)...`
    );

    let placedSwampTiles = 0;
    const maxRegionSize = 20;
    let allowNearCapitals = false; // Start by avoiding capitals

    while (placedSwampTiles < targetSwampTiles) {
      // Find a random empty tile
      let seedPos = -1;
      for (let attempt = 0; attempt < 100; attempt++) {
        const testPos = Math.floor(Math.random() * this.state.terrain.length);
        if (this.state.terrain[testPos] === TILE_EMPTY) {
          if (allowNearCapitals) {
            seedPos = testPos;
            break;
          } else {
            const tooCloseToCapital = this.state.capitals.some(
              (cap) =>
                this.calculateDistance(testPos, cap) < MIN_CAPITAL_DISTANCE
            );
            if (!tooCloseToCapital) {
              seedPos = testPos;
              break;
            }
          }
        }
      }

      // If we can't find a seed away from capitals, allow near capitals
      if (seedPos === -1 && !allowNearCapitals) {
        allowNearCapitals = true;
        console.log(
          `   Allowing swamps near capitals to meet ${percentage}% target...`
        );
        continue;
      }

      if (seedPos === -1) break; // No more empty tiles at all

      const region: number[] = [];
      region.push(seedPos);
      this.state.terrain[seedPos] = TILE_SWAMP;
      placedSwampTiles++;

      // Expand region organically
      const targetForRegion = Math.min(
        maxRegionSize,
        targetSwampTiles - placedSwampTiles + 1
      );

      for (let j = 1; j < targetForRegion; j++) {
        const candidates: number[] = [];

        region.forEach((pos) => {
          const row = Math.floor(pos / this.state.width);
          const col = pos % this.state.width;

          [
            [row - 1, col],
            [row + 1, col],
            [row, col - 1],
            [row, col + 1],
          ].forEach(([r, c]) => {
            if (
              r >= 0 &&
              r < this.state.height &&
              c >= 0 &&
              c < this.state.width
            ) {
              const adjPos = r * this.state.width + c;
              if (
                this.state.terrain[adjPos] === TILE_EMPTY &&
                !region.includes(adjPos)
              ) {
                candidates.push(adjPos);
              }
            }
          });
        });

        if (candidates.length === 0) break;

        const nextPos =
          candidates[Math.floor(Math.random() * candidates.length)];
        region.push(nextPos);
        this.state.terrain[nextPos] = TILE_SWAMP;
        placedSwampTiles++;
      }

      this.state.swamps.push(region);
    }

    console.log(
      `   Swamp regions spawned: ${this.state.swamps.length}, total tiles: ${placedSwampTiles}/${targetSwampTiles}`
    );
  }

  private calculateDistance(pos1: number, pos2: number): number {
    const row1 = Math.floor(pos1 / this.state.width);
    const col1 = pos1 % this.state.width;
    const row2 = Math.floor(pos2 / this.state.width);
    const col2 = pos2 % this.state.width;

    return Math.max(Math.abs(row1 - row2), Math.abs(col1 - col2));
  }

  private processTurn(): {
    swampDrains: Array<{ tile: number; player: number }>;
  } {
    this.state.turn++;

    // Log army generation for first 30 turns
    if (this.state.turn <= 30) {
      console.log(`\n🔄 TURN ${this.state.turn} - Army Generation:`);
    }

    // Generate armies
    for (let i = 0; i < this.state.terrain.length; i++) {
      const owner = this.state.terrain[i];
      if (owner >= 0) {
        // Capitals and cities generate every turn
        if (this.state.capitals.includes(i) || this.state.cities.includes(i)) {
          const before = this.state.armies[i];
          this.state.armies[i]++;
          if (this.state.turn <= 30 && this.state.capitals.includes(i)) {
            console.log(`  Capital ${i} (P${owner}): ${before} → ${this.state.armies[i]}`);
          }
        }
        // Regular tiles generate every 25 turns
        else if (this.state.turn % 25 === 0) {
          this.state.armies[i]++;
        }
      }
    }

    // Stronghold army generation: each tile gets +1 army every 4 turns
    if (this.state.turn % 4 === 0) {
      this.state.strongholds.forEach((stronghold) => {
        if (stronghold.owner >= 0) {
          stronghold.tiles.forEach((tilePos) => {
            if (this.state.terrain[tilePos] === stronghold.owner) {
              this.state.armies[tilePos]++;
            }
          });
        }
      });
    }

    // Swamp army drain: costs 1 army every 5 turns to maintain
    const swampDrains: Array<{ tile: number; player: number }> = [];
    if (this.state.turn % 5 === 0) {
      this.state.swamps.forEach((region) => {
        region.forEach((tilePos) => {
          const owner = this.state.terrain[tilePos];
          if (owner >= 0 && this.state.armies[tilePos] > 0) {
            this.state.armies[tilePos]--;
            swampDrains.push({ tile: tilePos, player: owner });

            // If armies reach 0, revert to unowned swamp
            if (this.state.armies[tilePos] === 0) {
              this.state.terrain[tilePos] = TILE_SWAMP;
            }
          }
        });
      });
    }

    // Store swamp drains in state for client to consume
    this.state.swampDrains = swampDrains;

    return { swampDrains };
  }

  attack(
    playerIndex: number,
    from: number,
    to: number
  ): {
    success: boolean;
    events: string[];
    attackInfo?: {
      attackForce: number;
      defenderLoss: number;
      isPlayerVsPlayer: boolean;
      territoryType: string;
      capitalCaptured?: number;
      territoryCaptured?: number;
    };
  } {
    // Validate move
    if (!this.isValidMove(playerIndex, from, to)) {
      return { success: false, events: [] };
    }

    const attackerArmies = this.state.armies[from];
    const defenderArmies = this.state.armies[to];
    const defenderOwner = this.state.terrain[to];
    const events: string[] = [];

    // Execute attack/move
    const attackForce = attackerArmies - 1;
    this.state.armies[from] = 1;

    // Track attack info for player vs player attacks
    let attackInfo:
      | {
          attackForce: number;
          defenderLoss: number;
          isPlayerVsPlayer: boolean;
          territoryType: string;
          capitalCaptured?: number;
          territoryCaptured?: number;
        }
      | undefined;

    if (defenderOwner === playerIndex) {
      // Moving to own territory - transfer armies
      this.state.armies[to] += attackForce;

      // Set attack info for own territory move
      attackInfo = {
        attackForce: attackForce,
        defenderLoss: 0,
        isPlayerVsPlayer: false,
        territoryType: "owned",
      };
      console.log("🏠 Move to owned territory detected");
    } else if (defenderOwner === TILE_EMPTY || defenderOwner === TILE_SWAMP) {
      // Capture neutral territory or swamp
      if (attackForce > defenderArmies) {
        this.state.terrain[to] = playerIndex;
        this.state.armies[to] = attackForce - defenderArmies;

        // Set attack info for neutral territory capture
        attackInfo = {
          attackForce: attackForce,
          defenderLoss: defenderArmies,
          isPlayerVsPlayer: false,
          territoryType: "neutral",
        };
      } else {
        // Failed to capture, armies are lost
        return { success: false, events };
      }
    } else if (defenderOwner === TILE_CITY) {
      // Attack city
      console.log("🏰 Attacking city");
      if (attackForce > defenderArmies) {
        this.state.terrain[to] = playerIndex;
        this.state.armies[to] = attackForce - defenderArmies;
        events.push(
          `${
            this.state.players[playerIndex]?.username || `Player ${playerIndex}`
          } captured a city!`
        );

        // Set attack info for city capture
        attackInfo = {
          attackForce: attackForce,
          defenderLoss: defenderArmies,
          isPlayerVsPlayer: false,
          territoryType: "city",
        };
        console.log("🏰 City attack info set:", attackInfo);
      } else {
        // City damaged but not captured - reduce defense like towers
        this.state.armies[to] = Math.max(0, defenderArmies - attackForce);

        // Still set attack info for failed city attack
        attackInfo = {
          attackForce: attackForce,
          defenderLoss: Math.min(defenderArmies, attackForce),
          isPlayerVsPlayer: false,
          territoryType: "city",
        };
        console.log("🏰 Failed city attack info set:", attackInfo);
        return { success: false, events, attackInfo };
      }
    } else if (defenderOwner === TILE_LOOKOUT_TOWER) {
      // Attack lookout tower
      const towerDefense = this.state.towerDefense[to] || 0;
      const remaining = towerDefense - attackForce;
      if (remaining <= 0) {
        // Tower captured
        this.state.terrain[to] = playerIndex;
        this.state.armies[to] = Math.abs(remaining);
        this.state.towerDefense[to] = 0;
        events.push(
          `${
            this.state.players[playerIndex]?.username || `Player ${playerIndex}`
          } captured a lookout tower!`
        );

        // Set attack info for tower capture
        attackInfo = {
          attackForce: attackForce,
          defenderLoss: towerDefense,
          isPlayerVsPlayer: false,
          territoryType: "tower",
        };
        console.log("🗼 Successful tower attack info set:", attackInfo);
      } else {
        // Tower damaged but not captured
        this.state.towerDefense[to] = remaining;

        // Still set attack info for failed tower attack
        attackInfo = {
          attackForce: attackForce,
          defenderLoss: Math.min(towerDefense, attackForce),
          isPlayerVsPlayer: false,
          territoryType: "tower",
        };
        console.log("🗼 Failed tower attack info set:", attackInfo);
        return { success: false, events, attackInfo };
      }
    } else if (defenderOwner >= 0 && defenderOwner !== playerIndex) {
      // Attack enemy territory
      console.log(" Attacking enemy territory");

      // Check if defender is on swamp tile - apply defensive bonus
      const isSwampTile = this.state.swamps.some((region) =>
        region.includes(to)
      );
      const swampPenalty = isSwampTile ? 0.25 : 0;
      const adjustedAttackForce = Math.floor(attackForce * (1 - swampPenalty));
      const remaining = defenderArmies - adjustedAttackForce;
      const defenderLoss = Math.min(defenderArmies, adjustedAttackForce);

      // Set attack info for player vs player attacks
      const isCapitalCapture = this.state.capitals[defenderOwner] === to;
      attackInfo = {
        attackForce: attackForce,
        defenderLoss: defenderLoss,
        isPlayerVsPlayer: true,
        territoryType: isCapitalCapture ? "capital" : "enemy",
      };
      console.log(" Enemy attack info set:", attackInfo);

      if (remaining <= 0) {
        this.state.terrain[to] = playerIndex;
        this.state.armies[to] = Math.abs(remaining);

        // Mark territory capture for the defender
        attackInfo.territoryCaptured = defenderOwner;

        // Check if capital was captured
        if (this.state.capitals[defenderOwner] === to) {
          if (this.state.gameMode === "elimination") {
            // Elimination mode: capturing capital eliminates the player
            this.eliminatePlayer(defenderOwner);
            events.push(
              `${
                this.state.players[playerIndex]?.username ||
                `Player ${playerIndex}`
              } eliminated ${
                this.state.players[defenderOwner]?.username ||
                `Player ${defenderOwner}`
              }!`
            );

            // Mark that a capital was captured for the server to handle
            attackInfo.capitalCaptured = defenderOwner;

            // Check for victory
            const remainingPlayers = this.state.players.filter(
              (p) => !p.eliminated
            );
            if (remainingPlayers.length === 1) {
              this.endGame(playerIndex);
            }
          } else {
            // Conquest mode: capital is just another tile
            this.state.capitals[defenderOwner] = -1;
            events.push(
              `${
                this.state.players[playerIndex]?.username ||
                `Player ${playerIndex}`
              } captured ${
                this.state.players[defenderOwner]?.username ||
                `Player ${defenderOwner}`
              }'s capital!`
            );
          }
        }

        // In conquest mode, check for victory after any territory capture
        if (this.state.gameMode === "conquest") {
          const playersWithTerritory = new Set(
            this.state.terrain.filter((t) => t >= 0)
          );
          if (playersWithTerritory.size === 1) {
            this.endGame(playerIndex);
          }
        }
      } else {
        this.state.armies[to] = remaining;
        return { success: false, events, attackInfo };
      }
    } else if (defenderOwner === TILE_STRONGHOLD) {
      // Attack neutral stronghold - use shared defense pool
      console.log("🏰 Attacking neutral stronghold tile");

      const stronghold = this.state.strongholds.find((s) =>
        s.tiles.includes(to)
      );
      if (!stronghold) {
        console.error("Stronghold not found for tile", to);
        return { success: false, events };
      }

      const remaining = stronghold.defense - attackForce;

      if (remaining <= 0) {
        // Stronghold captured! Claim all 4 tiles
        const leftoverArmies = Math.abs(remaining);
        const armiesPerTile = Math.floor(leftoverArmies / 4);
        const extraArmies = leftoverArmies % 4;

        stronghold.tiles.forEach((tile, index) => {
          this.state.terrain[tile] = playerIndex;
          this.state.armies[tile] =
            armiesPerTile + (index < extraArmies ? 1 : 0);
        });

        stronghold.owner = playerIndex;
        stronghold.defense = 0;

        // Apply +100 army bonus (25 per tile)
        stronghold.tiles.forEach((tile) => {
          this.state.armies[tile] += 25;
        });

        events.push(
          `${
            this.state.players[playerIndex]?.username || `Player ${playerIndex}`
          } captured a stronghold! +100 armies`
        );

        attackInfo = {
          attackForce: attackForce,
          defenderLoss: stronghold.defense,
          isPlayerVsPlayer: false,
          territoryType: "stronghold",
        };

        console.log(`🏰 Stronghold captured by player ${playerIndex}`);
      } else {
        // Stronghold damaged but not captured
        stronghold.defense = remaining;

        attackInfo = {
          attackForce: attackForce,
          defenderLoss: attackForce,
          isPlayerVsPlayer: false,
          territoryType: "stronghold",
        };

        console.log(`🏰 Stronghold defense reduced to ${remaining}`);
        return { success: false, events, attackInfo };
      }
    }

    // Check if capturing this tile completes a stronghold (for enemy territory captures)
    if (defenderOwner >= 0 && defenderOwner !== playerIndex) {
      this.checkStrongholdLoss(to, defenderOwner, events);
    }

    return { success: true, events, attackInfo };
  }

  private checkStrongholdLoss(
    lostTile: number,
    previousOwner: number,
    events: string[]
  ): void {
    // Find stronghold containing this tile
    const stronghold = this.state.strongholds.find((s) =>
      s.tiles.includes(lostTile)
    );

    if (!stronghold || stronghold.owner !== previousOwner) return;

    // Player lost a stronghold tile - they lose ownership
    stronghold.owner = -1;
    stronghold.defense = 120; // Reset to neutral with full defense

    // Convert all tiles back to neutral stronghold
    stronghold.tiles.forEach((tile) => {
      this.state.terrain[tile] = TILE_STRONGHOLD;
      this.state.armies[tile] = 0;
    });

    console.log(`🏰 Player ${previousOwner} lost stronghold ownership`);
  }

  private isValidMove(playerIndex: number, from: number, to: number): boolean {
    // Check ownership
    if (this.state.terrain[from] !== playerIndex) {
      console.log(
        `   Invalid: not owned by player ${playerIndex}, terrain[${from}] = ${this.state.terrain[from]}`
      );
      return false;
    }

    // Check army count
    if (this.state.armies[from] <= 1) {
      console.log(
        `   Invalid: insufficient armies, armies[${from}] = ${this.state.armies[from]}`
      );
      return false;
    }

    // Check adjacency
    if (!this.isAdjacent(from, to)) {
      console.log(`   Invalid: not adjacent, ${from} -> ${to}`);
      return false;
    }

    // Can't attack mountains or neutral villages
    if (this.state.terrain[to] === TILE_MOUNTAIN) {
      console.log(
        `   Invalid: target is mountain, terrain[${to}] = ${this.state.terrain[to]}`
      );
      return false;
    }

    console.log(
      `   Valid move: ${from}(${this.state.armies[from]}) -> ${to}(${this.state.armies[to]})`
    );
    return true;
  }

  private isAdjacent(from: number, to: number): boolean {
    const fromRow = Math.floor(from / this.state.width);
    const fromCol = from % this.state.width;
    const toRow = Math.floor(to / this.state.width);
    const toCol = to % this.state.width;

    const rowDiff = Math.abs(fromRow - toRow);
    const colDiff = Math.abs(fromCol - toCol);

    return (rowDiff === 1 && colDiff === 0) || (rowDiff === 0 && colDiff === 1);
  }

  private eliminatePlayer(playerIndex: number): void {
    // Calculate stats before elimination
    let territories = 0;
    let armies = 0;
    for (let i = 0; i < this.state.terrain.length; i++) {
      if (this.state.terrain[i] === playerIndex) {
        territories++;
        armies += this.state.armies[i];
      }
    }

    // Mark player as eliminated and store their stats
    this.state.players[playerIndex].eliminated = true;
    this.state.players[playerIndex].eliminationStats = { territories, armies };

    // Remove their capital
    this.state.capitals[playerIndex] = -1;

    // Convert their territory to ghost territory (keep player color but make it neutral)
    for (let i = 0; i < this.state.terrain.length; i++) {
      if (this.state.terrain[i] === playerIndex) {
        this.state.ghostTerrain[i] = playerIndex; // Remember the eliminated player
        this.state.terrain[i] = TILE_EMPTY; // Make it neutral
        // Halve the armies as ghost defense
        this.state.armies[i] = Math.floor(this.state.armies[i] / 2);
      }
    }
  }

  endGame(winner: number): void {
    this.state.gameEnded = true;
    this.state.winner = winner;
    if (this.gameInterval) {
      clearInterval(this.gameInterval);
    }
  }

  setGameMode(mode: GameMode): void {
    if (!this.state.gameStarted) {
      this.state.gameMode = mode;
    }
  }

  getGameMode(): GameMode {
    return this.state.gameMode;
  }

  setGameOptions(options: Partial<GameOptions>): void {
    if (!this.state.gameStarted) {
      const oldOptions = { ...this.state.options };
      const newOptions = { ...this.state.options, ...options };

      console.log(`🎛️ setGameOptions called:`, {
        incoming: options,
        old: oldOptions,
        new: newOptions,
      });

      // Regenerate map if any option that affects map generation changed
      const needsRegeneration =
        (options.boardSize && options.boardSize !== oldOptions.boardSize) ||
        (options.mountainDensity &&
          options.mountainDensity !== oldOptions.mountainDensity) ||
        (options.cityDensity &&
          options.cityDensity !== oldOptions.cityDensity) ||
        (options.towerDensity &&
          options.towerDensity !== oldOptions.towerDensity) ||
        (options.swampDensity !== undefined &&
          options.swampDensity !== oldOptions.swampDensity);

      if (needsRegeneration) {
        console.log(`🔄 Options changed, regenerating map...`);
        const currentMode = this.state.gameMode;
        const currentPlayers = [...this.state.players];
        this.state = this.initializeGame(currentMode, newOptions);

        console.log(`📐 New board: ${this.state.width}x${this.state.height}`);

        // Re-add players
        currentPlayers.forEach((player) => {
          this.addPlayer(player.id, player.username, player.isBot);
        });

        // Spawn cities and towers with new densities
        if (this.roomId !== "testing") {
          this.spawnCities();
          this.spawnLookoutTowers();
          this.spawnSwamps();
        }
      } else {
        // Just update options without regenerating
        this.state.options = newOptions;
      }
    }
  }

  getGameOptions(): GameOptions {
    return this.state.options;
  }

  ensurePreviewReady(): void {
    // Spawn cities and towers if not already spawned (for preview)
    if (
      this.state.cities.length === 0 &&
      this.state.lookoutTowers.length === 0 &&
      this.state.swamps.length === 0 &&
      this.roomId !== "testing"
    ) {
      console.log(
        `🎬 Preparing preview: spawning cities, towers, and swamps...`
      );
      this.spawnCities();
      this.spawnLookoutTowers();
      this.spawnSwamps();
      console.log(
        `✅ Preview ready: ${this.state.cities.length} cities, ${this.state.lookoutTowers.length} towers, ${this.state.swamps.length} swamp regions`
      );
    }
  }

  getMapData(): number[] {
    // Flatten strongholds: [count, tile1, tile2, tile3, tile4, owner, defense, ...]
    const strongholdData: number[] = [this.state.strongholds.length];
    this.state.strongholds.forEach((stronghold) => {
      strongholdData.push(
        ...stronghold.tiles,
        stronghold.owner,
        stronghold.defense
      );
    });

    // Flatten swamps: [regionCount, region1Length, ...region1Tiles, region2Length, ...region2Tiles, ...]
    const swampData: number[] = [this.state.swamps.length];
    this.state.swamps.forEach((region) => {
      swampData.push(region.length, ...region);
    });

    return [
      this.state.width,
      this.state.height,
      this.state.cities.length,
      ...this.state.cities,
      this.state.lookoutTowers.length,
      ...this.state.lookoutTowers,
      ...strongholdData,
      ...swampData,
      ...this.state.armies,
      ...this.state.terrain,
      ...this.state.towerDefense,
      ...this.state.ghostTerrain,
    ];
  }

  getState(): GameState {
    return { ...this.state };
  }

  reset(): void {
    if (this.gameInterval) {
      clearInterval(this.gameInterval);
    }
    const currentMode = this.state.gameMode;
    const currentOptions = this.state.options;
    this.state = this.initializeGame(currentMode, currentOptions);
  }

  isStarted(): boolean {
    return this.state.gameStarted;
  }

  isEnded(): boolean {
    return this.state.gameEnded;
  }

  /** Eliminate a player (abandon / reconnect grace expired). */
  markEliminated(playerIndex: number): void {
    const player = this.state.players[playerIndex];
    if (!player || player.eliminated) return;
    this.eliminatePlayer(playerIndex);
    const remaining = this.state.players.filter((p) => !p.eliminated);
    if (this.state.gameStarted && remaining.length === 1) {
      this.endGame(remaining[0].index);
    } else if (this.state.gameStarted && remaining.length === 0) {
      this.endGame(-1);
    }
  }

  territoryCount(playerIndex: number): number {
    return this.state.terrain.filter((t) => t === playerIndex).length;
  }

  stop(): void {
    if (this.gameInterval) clearInterval(this.gameInterval);
  }
}
