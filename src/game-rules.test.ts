import { Game } from "./game";

function startedGame(room = "rules") {
  const game = new Game(room);
  game.addPlayer("a", "Alice");
  game.addPlayer("b", "Bob");
  game.startGame();
  return game;
}

function adjacentEmpty(game: Game, from: number): number {
  const state = game.getState();
  const w = state.width;
  const candidates = [from - w, from + w, from - 1, from + 1];
  const target = candidates.find(
    (c) => c >= 0 && c < state.terrain.length && state.terrain[c] === -1
  );
  if (target === undefined) throw new Error("no adjacent empty tile");
  return target;
}

describe("game rules", () => {
  it("caps rooms at 8 players and rejects duplicate seats", () => {
    const game = new Game("cap");
    for (let i = 0; i < 8; i++) {
      expect(game.addPlayer(`p${i}`, `Player ${i}`)).toBe(i);
    }
    expect(game.addPlayer("p8", "Player 8")).toBe(-1);
    expect(game.addPlayer("p0", "Duplicate")).toBe(-1);
  });

  it("expands into empty territory and refuses invalid moves", () => {
    const game = startedGame();
    const state = game.getState();
    const capital = state.capitals[0];
    state.armies[capital] = 10;
    const target = adjacentEmpty(game, capital);
    const result = game.attack(0, capital, target);
    expect(result.success).toBe(true);
    expect(game.getState().terrain[target]).toBe(0);
    // Non-adjacent and not-owned moves fail.
    expect(game.attack(0, capital, capital + 50).success).toBe(false);
    expect(game.attack(1, target, capital).success).toBe(false);
    game.stop();
  });

  it("capturing a capital eliminates and ends a 2-player game", () => {
    const game = startedGame();
    const state = game.getState();
    const enemyCapital = state.capitals[1];
    const w = state.width;
    const staging = [enemyCapital - w, enemyCapital + w, enemyCapital - 1, enemyCapital + 1].find(
      (c) => c >= 0 && c < state.terrain.length && state.terrain[c] !== -2
    )!;
    state.terrain[staging] = 0;
    state.armies[staging] = 500;
    state.armies[enemyCapital] = 1;
    const result = game.attack(0, staging, enemyCapital);
    expect(result.success).toBe(true);
    expect(result.attackInfo?.capitalCaptured).toBe(1);
    expect(game.getState().players[1].eliminated).toBe(true);
    expect(game.isEnded()).toBe(true);
    expect(game.getState().winner).toBe(0);
    game.stop();
  });

  it("markEliminated ends the game when one player remains", () => {
    const game = startedGame();
    game.markEliminated(1);
    expect(game.getState().players[1].eliminated).toBe(true);
    expect(game.isEnded()).toBe(true);
    expect(game.getState().winner).toBe(0);
    game.stop();
  });

  it("city and tower capture events fire", () => {
    const game = startedGame();
    const state = game.getState();
    const capital = state.capitals[0];
    const target = adjacentEmpty(game, capital);
    state.terrain[target] = -6; // city
    state.cities.push(target);
    state.armies[target] = 1;
    state.armies[capital] = 50;
    const result = game.attack(0, capital, target);
    expect(result.success).toBe(true);
    expect(result.events.join(" ")).toMatch(/city/i);
    game.stop();
  });
});
