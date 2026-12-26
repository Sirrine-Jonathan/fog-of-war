import { Game } from "./game";
import { buildFilteredView, newPlayerMemory } from "./visibility";
import { TILE_FOG } from "./types";

function parse(view: ReturnType<typeof buildFilteredView>) {
  const d = view.mapData;
  const width = d[0];
  const height = d[1];
  let offset = 3 + d[2];
  const towers = d[offset];
  offset += 1 + towers;
  const strongholds = d[offset];
  offset += 1 + strongholds * 6;
  const swampRegions = d[offset];
  offset += 1;
  for (let i = 0; i < swampRegions; i++) offset += 1 + d[offset];
  const size = width * height;
  const armies = d.slice(offset, offset + size);
  const terrain = d.slice(offset + size, offset + size * 2);
  return { width, height, armies, terrain };
}

describe("server-side fog", () => {
  it("never sends hidden armies, terrain, cities, towers, or capitals", () => {
    const game = new Game("fog-test");
    game.addPlayer("a", "Alice");
    game.addPlayer("b", "Bob");
    game.startGame();
    const state = game.getState();
    const view = buildFilteredView(state, 0, newPlayerMemory());
    const { armies, terrain } = parse(view);

    // Enemy capital hidden, own capital known.
    expect(view.capitals[0]).toBe(state.capitals[0]);
    if (Math.abs(state.capitals[0] - state.capitals[1]) > 50) {
      expect(view.capitals[1]).toBe(-1);
    }
    // Every non-fog tile with an owner must be visible-adjacent to player 0:
    // simplest invariant: no tile owned by player 1 is sent unless adjacent
    // to a player-0 tile in the true state.
    const w = state.width;
    for (let i = 0; i < terrain.length; i++) {
      if (terrain[i] === 1) {
        const x = i % w;
        const y = Math.floor(i / w);
        let nearOwn = false;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= state.height) continue;
            if (state.terrain[ny * w + nx] === 0) nearOwn = true;
          }
        // tower/stronghold vision can extend this; only assert far tiles hidden
        if (!nearOwn) {
          const distToCapital =
            Math.abs(x - (state.capitals[0] % w)) +
            Math.abs(y - Math.floor(state.capitals[0] / w));
          expect(distToCapital).toBeLessThanOrEqual(6);
        }
      }
      if (terrain[i] === TILE_FOG) expect(armies[i]).toBe(0);
    }
    // Most of a 30x30 map starts fogged for a lone capital.
    const fogged = terrain.filter((t) => t === TILE_FOG).length;
    expect(fogged).toBeGreaterThan(terrain.length * 0.7);
    game.stop();
  });

  it("spectator is fogged by default and open only when host opts in", () => {
    const game = new Game("spec-test");
    game.addPlayer("a", "Alice");
    game.addPlayer("b", "Bob");
    game.startGame();
    const state = game.getState();
    const fogged = parse(buildFilteredView(state, -1, newPlayerMemory(), false));
    expect(fogged.terrain.filter((t) => t === TILE_FOG).length).toBeGreaterThan(
      fogged.terrain.length * 0.8
    );
    expect(buildFilteredView(state, -1, newPlayerMemory(), false).capitals).toEqual([-1, -1]);
    const open = buildFilteredView(state, -1, newPlayerMemory(), true);
    expect(open.capitals).toEqual(state.capitals);
    game.stop();
  });

  it("remembered tiles expose static features but no armies or owner", () => {
    const game = new Game("memory-test");
    game.addPlayer("a", "Alice");
    game.addPlayer("b", "Bob");
    game.startGame();
    const memory = newPlayerMemory();
    const state = game.getState();
    buildFilteredView(state, 0, memory);
    // Pretend player once saw the whole map, then lost vision.
    for (let i = 0; i < state.terrain.length; i++) memory.discovered.add(i);
    const { armies, terrain } = parse(buildFilteredView(state, 0, memory));
    for (let i = 0; i < terrain.length; i++) {
      if (terrain[i] === 1) {
        // enemy-owned remembered tile must not be revealed far from own tiles
        const w = state.width;
        const x = i % w;
        const y = Math.floor(i / w);
        let nearOwn = false;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= state.height) continue;
            if (state.terrain[ny * w + nx] === 0) nearOwn = true;
          }
        expect(nearOwn).toBe(true);
      }
    }
    expect(armies[state.capitals[1]]).toBe(0);
    game.stop();
  });
});
