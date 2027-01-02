export type Rpc = (
  method: string,
  params: unknown[]
) => Promise<unknown>;

const ENDPOINT =
  "https://ethereum-rpc.publicnode.com";

export const TRANSFER =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ADDRESS = /^0x[0-9a-f]{40}$/i;
const WORD = /^0x[0-9a-f]{64}$/i;

export function rpcClient(http = fetch): Rpc {
  let id = 0;

  return async (method, params) => {
    const requestId = ++id;

    const res = await http(
      process.env.RPC_URL || ENDPOINT,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: requestId,
          method,
          params
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    if (!res.ok) {
      throw new Error("RPC HTTP " + res.status);
    }

    const body = await res.json();

    if (
      !body ||
      body.id !== requestId ||
      body.error ||
      !("result" in body)
    ) {
      throw new Error("RPC failed: " + method);
    }

    return body.result;
  };
}

function qty(x: unknown): bigint {
  if (
    typeof x !== "string" ||
    !/^0x[0-9a-f]+$/i.test(x)
  ) {
    throw new Error("Invalid RPC quantity");
  }

  return BigInt(x);
}

export type Transfer = {
  token: string;
  from: string;
  to: string;
  amount: bigint;
  key: string;
};

export async function fetchData(
  request: string,
  rpc = rpcClient()
) {
  const m = request.trim().match(
    /^(?:wallet\s+)?(0x[0-9a-f]{40})(?:\s+(0x[0-9a-f]{40}))?$/i
  );

  if (!m) {
    throw new Error(
      "Use wallet address and optional token contract address"
    );
  }

  const wallet = m[1].toLowerCase();
  const token = m[2]?.toLowerCase();

  if (qty(await rpc("eth_chainId", [])) !== 1n) {
    throw new Error("Expected Ethereum mainnet");
  }

  const head = await rpc(
    "eth_getBlockByNumber",
    ["finalized", false]
  ) as any;

  if (!head || !WORD.test(head.hash)) {
    throw new Error("Finalized block unavailable");
  }

  const end = qty(head.number);
  const start = end >= 127n ? end - 127n : 0n;

  const hex = (v: bigint) =>
    "0x" + v.toString(16);

  const anchor = new Date(
    Number(qty(head.timestamp)) * 1000
  ).toISOString();

  const indexed =
    "0x" + wallet.slice(2).padStart(64, "0");

  const base = {
    fromBlock: hex(start),
    toBlock: hex(end),
    ...(token ? { address: token } : {})
  };

  const [sent, received] = await Promise.all([
    rpc("eth_getLogs", [{
      ...base,
      topics: [TRANSFER, indexed]
    }]),
    rpc("eth_getLogs", [{
      ...base,
      topics: [TRANSFER, null, indexed]
    }]),
  ]);

  if (!Array.isArray(sent) || !Array.isArray(received)) {
    throw new Error("Invalid logs response");
  }

  const events = new Map<string, Transfer>();
  let skipped = 0;

  for (const log of [...sent, ...received]) {
    if (
      !log ||
      !Array.isArray(log.topics) ||
      log.topics[0]?.toLowerCase() !== TRANSFER
    ) {
      throw new Error("Invalid transfer log");
    }

    if (log.topics.length === 4) {
      skipped++;
      continue;
    }

    if (
      log.topics.length !== 3 ||
      !WORD.test(log.topics[1]) ||
      !WORD.test(log.topics[2]) ||
      !WORD.test(log.data) ||
      !ADDRESS.test(log.address) ||
      !WORD.test(log.transactionHash) ||
      log.removed === true
    ) {
      throw new Error("Malformed transfer log");
    }

    const n = qty(log.blockNumber);

    if (n < start || n > end) {
      throw new Error("Log outside requested blocks");
    }

    const from =
      "0x" + log.topics[1].slice(-40).toLowerCase();

    const to =
      "0x" + log.topics[2].slice(-40).toLowerCase();

    const contract = log.address.toLowerCase();

    if (
      (from !== wallet && to !== wallet) ||
      (token && token !== contract)
    ) {
      throw new Error("Unexpected log outside filters");
    }

    const key =
      log.transactionHash.toLowerCase() +
      ":" + qty(log.logIndex);

    const event = {
      token: contract,
      from,
      to,
      amount: qty(log.data),
      key
    };

    const old = events.get(key);

    if (
      old &&
      (
        old.amount !== event.amount ||
        old.from !== from ||
        old.to !== to ||
        old.token !== contract
      )
    ) {
      throw new Error("Conflicting duplicate log");
    }

    events.set(key, event);
  }

  const check = await rpc(
    "eth_getBlockByNumber",
    [hex(end), false]
  ) as any;

  if (
    !check ||
    check.hash !== head.hash ||
    qty(check.number) !== end
  ) {
    throw new Error("Block changed during read");
  }

  return {
    wallet,
    token,
    start,
    end,
    anchor,
    hash: head.hash,
    transfers: [...events.values()],
    skipped
  };
}
