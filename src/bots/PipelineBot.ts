import { BaseBot } from "./BaseBot";

export class PipelineBot extends BaseBot {
  makeMove() {
    const { armies, terrain, capitals } = this.gameState;
    const ourCapital = capitals[this.gameState.playerIndex];
    
    if (ourCapital === -1) return;

    // Find frontier tiles (our tiles adjacent to empty/fog)
    const frontierTiles: number[] = [];
    for (let i = 0; i < terrain.length; i++) {
      if (terrain[i] === this.gameState.playerIndex) {
        const adjacent = this.getAdjacentTiles(i);
        if (adjacent.some(adj => terrain[adj] === -1 || terrain[adj] === -3)) {
          frontierTiles.push(i);
        }
      }
    }

    // PRIORITY 1: Expand from any frontier with 2+ armies
    for (const frontier of frontierTiles) {
      if (armies[frontier] >= 2) {
        const adjacent = this.getAdjacentTiles(frontier);
        for (const adj of adjacent) {
          if ((terrain[adj] === -1 || terrain[adj] === -3) && !this.wouldCreateLoop(frontier, adj)) {
            this.attack(frontier, adj);
            return;
          }
        }
      }
    }

    // PRIORITY 2: Feed armies from capital to frontier with only 1 army
    if (armies[ourCapital] >= 2) {
      for (const frontier of frontierTiles) {
        if (armies[frontier] === 1) {
          // Move capital toward this frontier
          const adjacent = this.getAdjacentTiles(ourCapital);
          for (const adj of adjacent) {
            if (terrain[adj] === this.gameState.playerIndex && !this.wouldCreateLoop(ourCapital, adj)) {
              const distBefore = this.getDistance(ourCapital, frontier);
              const distAfter = this.getDistance(adj, frontier);
              if (distAfter < distBefore) {
                this.attack(ourCapital, adj);
                return;
              }
            }
          }
        }
      }
    }
  }

  private getDistance(from: number, to: number): number {
    const fromX = from % this.gameState.width;
    const fromY = Math.floor(from / this.gameState.width);
    const toX = to % this.gameState.width;
    const toY = Math.floor(to / this.gameState.width);
    return Math.abs(fromX - toX) + Math.abs(fromY - toY);
  }
}
