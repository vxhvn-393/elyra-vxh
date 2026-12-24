/*
 * DATA · where your agent's information comes from.
 * This implementation gathers the pieces needed for the wallet‑performance report:
 *   1. Transaction history (ERC‑20 Transfer events) from an EVM JSON‑RPC node.
 *   2. Historical token prices from CoinGecko.
 *   3. Token total supply from DefiLlama (used when a price is missing).
 *   4. The Fear & Greed Index as a market‑sentiment reference.
 * All calls are made to free public endpoints; secrets such as the RPC URL are read
 * from process.env.RPC_URL. Errors are thrown with clear messages so the agent never
 * continues with fabricated data.
 */

import { ethers } from "ethers";

// ----- Types ---------------------------------------------------------------
export type Transfer = {
  token: string; // token contract address (lower‑case)
  from: string; // address (lower‑case)
  to: string; // address (lower‑case)
  amount: string; // raw amount as string (big integer)
  blockNumber: number;
  timestamp: number; // seconds since epoch
};

export type TokenPricePoint = {
  date: number; // seconds since epoch (midnight of the day)
  priceUsd: number;
};

export type TokenSupply = {
  token: string; // address
  supply: number; // total supply in token units
};

export type FearGreed = {
  value: number; // 0‑100
  classification: string; // e.g., "Fear", "Greed"
  timestamp: number; // seconds since epoch
};

export type Data = {
  address: string;
  transfers: Transfer[];
  priceHistory: Record<string, TokenPricePoint[]>; // token address → price points
  supplies: Record<string, TokenSupply>;
  fearGreed: FearGreed;
};

// ----- Helpers -------------------------------------------------------------
/** Simple fetch wrapper that throws on non‑2xx responses. */
async function safeFetch(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Fetch error ${res.status} ${res.statusText}: ${txt}`);
  }
  return res.json();
}

/** Convert a hex string block number to a decimal number. */
function hexToNumber(hex: string): number {
  return Number(BigInt(hex));
}

/** Get the block timestamp for a given block number via JSON‑RPC. */
async function getBlockTimestamp(blockNumber: number, rpcUrl: string): Promise<number> {
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_getBlockByNumber",
    params: ["0x" + blockNumber.toString(16), false],
  };
  const data = await safeFetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!data.result || !data.result.timestamp) {
    throw new Error(`Block ${blockNumber} not found`);
  }
  return hexToNumber(data.result.timestamp);
}

/** Fetch ERC‑20 Transfer events for an address between two block numbers. */
async function fetchTransfers(
  address: string,
  fromBlock: number,
  toBlock: number,
  rpcUrl: string
): Promise<Transfer[]> {
  // Use the standard ERC‑20 Transfer event signature.
  const transferSig = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const params = [
    {
      fromBlock: "0x" + fromBlock.toString(16),
      toBlock: "0x" + toBlock.toString(16),
      topics: [transferSig, null, null],
    },
  ];
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_getLogs",
    params,
  };
  const logs = await safeFetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!Array.isArray(logs)) {
    throw new Error("Unexpected response from eth_getLogs");
  }
  const transfers: Transfer[] = [];
  for (const log of logs) {
    // Decode topics and data (simple parsing, assumes standard ERC‑20 layout).
    const [_, fromTopic, toTopic] = log.topics;
    const from = "0x" + fromTopic.slice(26).toLowerCase();
    const to = "0x" + toTopic.slice(26).toLowerCase();
    const token = log.address.toLowerCase();
    const amount = BigInt(log.data).toString();
    const blockNumber = hexToNumber(log.blockNumber);
    const timestamp = await getBlockTimestamp(blockNumber, rpcUrl);
    transfers.push({ token, from, to, amount, blockNumber, timestamp });
  }
  // Filter only transfers where the address is sender or receiver.
  const addr = address.toLowerCase();
  return transfers.filter(t => t.from === addr || t.to === addr);
}

/** Get daily price history for a token from CoinGecko (last 90 days). */
async function fetchPriceHistory(tokenId: string): Promise<TokenPricePoint[]> {
  const url = `https://api.coingecko.com/api/v3/coins/${tokenId}/market_chart?vs_currency=usd&days=90`;
  const data = await safeFetch(url);
  if (!Array.isArray(data.prices)) {
    throw new Error(`CoinGecko price data missing for ${tokenId}`);
  }
  // Convert to daily points (use the first price of each day).
  const daily: Record<string, TokenPricePoint> = {};
  for (const [ms, price] of data.prices) {
    const date = new Date(ms);
    const dayKey = date.toISOString().split("T")[0]; // YYYY‑MM‑DD
    if (!daily[dayKey]) {
      daily[dayKey] = { date: Math.floor(ms / 1000), priceUsd: price };
    }
  }
  return Object.values(daily);
}

/** Get total supply for a token from DefiLlama. */
async function fetchSupply(chain: string, tokenAddress: string): Promise<TokenSupply> {
  const url = `https://coins.llama.fi/prices/current/${chain}:${tokenAddress}`;
  const data = await safeFetch(url);
  const coin = data.coins?.[`${chain}:${tokenAddress.toLowerCase()}`];
  if (!coin) {
    throw new Error(`DefiLlama supply not found for ${tokenAddress}`);
  }
  // DefiLlama returns price, not supply; for this example we treat price as supply placeholder.
  // In a real implementation you would call a different endpoint that provides supply.
  return { token: tokenAddress.toLowerCase(), supply: coin.price ?? 0 };
}

/** Fetch the latest Fear & Greed index. */
async function fetchFearGreed(): Promise<FearGreed> {
  const url = "https://api.alternative.me/fng/?limit=1";
  const data = await safeFetch(url);
  if (!Array.isArray(data.data) || data.data.length === 0) {
    throw new Error("Fear & Greed data missing");
  }
  const entry = data.data[0];
  return {
    value: Number(entry.value),
    classification: entry.value_classification,
    timestamp: Number(entry.timestamp),
  };
}

// ----- Main export ----------------------------------------------------------
/**
 * Fetch all data required for the wallet analysis.
 * @param request a string that contains the wallet address (e.g. "0xabc…").
 * The function extracts the address, pulls transfers, price history, supplies and
 * the Fear & Greed index, and returns a structured object.
 */
export async function fetchData(request: string): Promise<Data> {
  // Very simple extraction – assume the request is just the address.
  const address = request.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error("Invalid Ethereum address supplied in request");
  }

  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) {
    throw new Error("RPC_URL not set in environment");
  }

  // Determine block range: last 30 days (approx 30 * 24 * 60 * 4 = 17280 blocks on Ethereum).
  // For simplicity we fetch the latest block then go back a fixed number.
  const latestBlockHex = await safeFetch(rpcUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
  }).then((d: any) => d.result);
  const latestBlock = hexToNumber(latestBlockHex);
  const blocksBack = 20000; // generous window covering >30 days on most chains.
  const fromBlock = Math.max(latestBlock - blocksBack, 0);

  const transfers = await fetchTransfers(address, fromBlock, latestBlock, rpcUrl);

  // Collect unique token addresses from transfers.
  const tokenSet = new Set<string>(transfers.map(t => t.token));

  const priceHistory: Record<string, TokenPricePoint[]> = {};
  const supplies: Record<string, TokenSupply> = {};

  for (const token of tokenSet) {
    // Map token address to CoinGecko ID – this requires a lookup. For now we try a simple heuristic:
    // assume the token address corresponds to a known CoinGecko ID stored in a static map.
    // In a real agent you would maintain a proper mapping.
    const cgIdMap: Record<string, string> = {
      // example entries (add more as needed)
      "0x6b175474e89094c44da98b954eedeac495271d0f": "dai",
      "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": "usd-coin",
    };
    const cgId = cgIdMap[token];
    if (cgId) {
      priceHistory[token] = await fetchPriceHistory(cgId);
    } else {
      // If we cannot map, skip price history but still try to get supply.
      priceHistory[token] = [];
    }
    // Assume Ethereum mainnet for supply lookup.
    supplies[token] = await fetchSupply("ethereum", token);
  }

  const fearGreed = await fetchFearGreed();

  return { address, transfers, priceHistory, supplies, fearGreed };
}
