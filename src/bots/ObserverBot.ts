import { BaseBot } from "./BaseBot";

export class ObserverBot extends BaseBot {
  makeMove() {
    const { armies, terrain, capitals } = this.gameState;
    const ourCapital = capitals[this.gameState.playerIndex];
    const turn = this.currentTurn;
    
    // Log state for first 30 turns
    if (turn <= 30) {
      console.log(`\n=== Turn ${turn} - ${this.botName} (P${this.gameState.playerIndex}) ===`);
      console.log(`Capital: tile ${ourCapital}, armies: ${armies[ourCapital]}`);
      
      // Count our tiles
      let ourTiles = 0;
      let totalArmies = 0;
      for (let i = 0; i < terrain.length; i++) {
        if (terrain[i] === this.gameState.playerIndex) {
          ourTiles++;
          totalArmies += armies[i];
        }
      }
      console.log(`Total: ${ourTiles} tiles, ${totalArmies} armies`);
      
      // Show adjacent tiles to capital
      if (ourCapital !== -1) {
        const adjacent = this.getAdjacentTiles(ourCapital);
        console.log(`Capital adjacent tiles:`);
        adjacent.forEach(adj => {
          console.log(`  ${adj}: terrain=${terrain[adj]}, armies=${armies[adj]}`);
        });
      }
    }
    
    // Don't make any moves
  }
}
