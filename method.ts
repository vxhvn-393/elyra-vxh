/*
 * METHOD · the heart of your agent: what it does with the data.
 * This implementation analyses a wallet’s performance over the last 30 days,
 * 90 days, and since inception. It calculates realized gains/losses, current
 * unrealized PnL, and compares the wallet’s return to the Fear & Greed index.
 * The result is rendered as a Markdown report.
 */
import { fetchData } from "./data.js";
import { render, type Findings } from "./report.js";
import { BigNumber } from "ethers";

/**
 * Convert a token amount (big integer string) to a decimal number using its
 * decimals. For simplicity we assume 18 decimals for all tokens.
 */
function toDecimal(amount: string, decimals = 18): number {
  return Number(BigNumber.from(amount).div(BigNumber.from(10).pow(decimals)).toString());
}

/**
 * Find the price of a token on a specific timestamp using the daily price
 * history. If the exact day is missing, we use the closest earlier price.
 */
function priceAt(history: { date: number; priceUsd: number }[], ts: number): number | undefined {
  const targetDay = Math.floor(ts / 86400) * 86400; // midnight of that day
  let best: { date: number; priceUsd: number } | undefined;
  for (const p of history) {
    if (p.date <= targetDay) {
      if (!best || p.date > best.date) best = p;
    }
  }
  return best?.priceUsd;
}

/**
 * Calculate net USD value change for a wallet over a period.
 * Returns realized gain/loss and current unrealized PnL.
 */
function analyzePeriod(
  transfers: ReturnType<typeof fetchData>['transfers'],
  priceHistory: ReturnType<typeof fetchData>['priceHistory'],
  startTs: number,
  endTs: number
) {
  let realized = 0;
  let unrealized = 0;
  const holdings: Record<string, number> = {};

  for (const t of transfers) {
    if (t.timestamp < startTs || t.timestamp > endTs) continue;
    const amount = toDecimal(t.amount);
    const history = priceHistory[t.token] ?? [];
    const price = priceAt(history, t.timestamp);
    if (price === undefined) continue; // skip if no price

    const value = amount * price;
    if (t.to === t.address) {
      // inbound transfer (buy)
      realized -= value;
      holdings[t.token] = (holdings[t.token] ?? 0) + amount;
    } else if (t.from === t.address) {
      // outbound transfer (sell)
      realized += value;
      holdings[t.token] = (holdings[t.token] ?? 0) - amount;
    }
  }

  // Unrealized PnL for current holdings at end of period
  for (const [token, amt] of Object.entries(holdings)) {
    const history = priceHistory[token] ?? [];
    const price = priceAt(history, endTs) ?? 0;
    unrealized += amt * price;
  }

  return { realized, unrealized };
}

export async function run(request: string): Promise<string> {
  const data = await fetchData(request);

  const now = Math.floor(Date.now() / 1000);
  const thirtyDaysAgo = now - 30 * 86400;
  const ninetyDaysAgo = now - 90 * 86400;

  const inception = Math.min(...data.transfers.map(t => t.timestamp));

  const p30 = analyzePeriod(data.transfers, data.priceHistory, thirtyDaysAgo, now);
  const p90 = analyzePeriod(data.transfers, data.priceHistory, ninetyDaysAgo, now);
  const pAll = analyzePeriod(data.transfers, data.priceHistory, inception, now);

  const findings: Findings = {
    title: `Wallet performance for ${data.address}`,
    points: [
      `30‑day net change: ${p30.realized.toFixed(2)} USD (realized) + ${p30.unrealized.toFixed(2)} USD (unrealized)`,
      `90‑day net change: ${p90.realized.toFixed(2)} USD + ${p90.unrealized.toFixed(2)} USD`,
      `All‑time net change: ${pAll.realized.toFixed(2)} USD + ${pAll.unrealized.toFixed(2)} USD`,
      `Fear & Greed index: ${data.fearGreed.value} (${data.fearGreed.classification})`,
    ],
    evidence: [
      `Transfers processed: ${data.transfers.length}`,
      `Tokens tracked: ${Object.keys(data.priceHistory).length}`,
      `Last Fear & Greed data fetched at ${new Date(data.fearGreed.timestamp * 1000).toISOString()}`,
    ],
    data,
  };

  return render(findings);
}
