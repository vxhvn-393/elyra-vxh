/*
 * TEST · runs your method on a real example, without Elyra.
 * Run it with: npm test
 * This file now runs the method on three realistic wallet queries and prints the results.
 */
import { run } from "./method.js";

async function main() {
  // Example 1: Analyze a wallet that has been active for a while
  const wallet1 = "0x742d35Cc6634C0532925a3b844Bc454e4438f44e"; // Bitfinex hot wallet
  console.log("\n--- Wallet 1 ---\n");
  console.log(await run(`wallet ${wallet1}`));

  // Example 2: A newer wallet with a few recent transfers
  const wallet2 = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"; // Example address
  console.log("\n--- Wallet 2 ---\n");
  console.log(await run(`wallet ${wallet2}`));

  // Example 3: A wallet that has no activity (edge case)
  const wallet3 = "0x0000000000000000000000000000000000000000";
  console.log("\n--- Wallet 3 (no activity) ---\n");
  console.log(await run(`wallet ${wallet3}`));
}

main().catch(err => {
  console.error("Error running tests:", err);
  process.exit(1);
});