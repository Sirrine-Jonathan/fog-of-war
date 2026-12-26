import { ObserverBot } from "./src/bots/ObserverBot";

// Create observer bot
const bot = new ObserverBot("Observer", "test", "http://localhost:5173");

console.log("Observer bot created. Watching game state for 60 seconds...");

// Keep alive for 60 seconds
setTimeout(() => {
  console.log("Test complete");
  process.exit(0);
}, 60000);
