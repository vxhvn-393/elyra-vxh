import assert from "node:assert/strict";
import { test } from "node:test";

import {
  fetchData,
  rpcClient,
  TRANSFER,
  type Rpc
} from "./data.js";

import { run } from "./method.js";

const wallet = "0x" + "1".repeat(40);
const other = "0x" + "2".repeat(40);
const token = "0x" + "3".repeat(40);

const topic = (a: string) =>
  "0x" + a.slice(2).padStart(64, "0");

const header = {
  number: "0x100",
  hash: "0x" + "a".repeat(64),
  timestamp: "0x67760000"
};

const log = (
  from: string,
  to: string,
  amount: bigint,
  index: number
) => ({
  address: token,
  topics: [
    TRANSFER,
    topic(from),
    topic(to)
  ],
  data: "0x" +
    amount.toString(16).padStart(64, "0"),

  transactionHash: "0x" + "b".repeat(64),
  blockNumber: "0xff",
  logIndex: "0x" + index.toString(16),
  removed: false,
});

const self = log(wallet, wallet, 100n, 2);
const send = log(wallet, other, 8n, 0);
const receive = log(other, wallet, 20n, 1);

const mock = (
  out: unknown = [send, self],
  incoming: unknown = [receive, self]
): Rpc =>
  async (method, params) => {
    switch (method) {
      case "eth_chainId":
        return "0x1";

      case "eth_getBlockByNumber":
        return header;

      case "eth_getLogs":
        return (params[0] as any).topics[1] === null
          ? incoming
          : out;

      default:
        throw new Error("Unexpected RPC");
    }
  };

test("deduplicate self transfers", async () =>
  assert.equal(
    (await fetchData(wallet, mock())).transfers.length,
    3
  )
);

test("direction totals and self count", async () =>
  assert.match(
    await run(wallet, mock()),
    /received raw=20 \| sent raw=8 \| net raw=12 \| self=1/
  )
);

test("empty window", async () =>
  assert.match(
    await run(wallet, mock([], [])),
    /Unique ERC-20-style events: 0/
  )
);

test("wallet prefix and block range", async () => {
  const d = await fetchData("wallet " + wallet, mock());

  assert.equal(d.start, 129n);
  assert.equal(d.end, 256n);
});

test("token contract filter", async () => {
  let calls = 0;

  await fetchData(
    wallet + " " + token,
    async (m, p) => {
      if (m === "eth_getLogs") {
        assert.equal((p[0] as any).address, token);
        calls++;
      }

      return mock()(m, p);
    }
  );

  assert.equal(calls, 2);
});

test("invalid address", async () =>
  assert.rejects(
    fetchData("invalid", mock()),
    /wallet address/
  )
);

test("wrong chain", async () =>
  assert.rejects(
    fetchData(wallet, async () => "0x2"),
    /mainnet/
  )
);

test("NFT-style log excluded", async () => {
  const nft = {
    ...send,
    topics: [...send.topics, topic(other)]
  };

  assert.equal(
    (await fetchData(wallet, mock([nft], [])))
      .transfers.length,
    0
  );
});

test("malformed log", async () =>
  assert.rejects(
    fetchData(
      wallet,
      mock([{ ...send, data: "0x" }], [])
    ),
    /Malformed/
  )
);

test("conflicting duplicate", async () =>
  assert.rejects(
    fetchData(
      wallet,
      mock([self], [{ ...self, data: receive.data }])
    ),
    /Conflicting/
  )
);

test("unrelated log", async () =>
  assert.rejects(
    fetchData(
      wallet,
      mock([log(other, other, 1n, 3)], [])
    ),
    /outside filters/
  )
);

test("large raw values stay exact", async () => {
  const big = 900719925474099312345n;

  assert.match(
    await run(
      wallet,
      mock([], [log(other, wallet, big, 4)])
    ),
    new RegExp("received raw=" + big)
  );
});

test("RPC error handling", async () =>
  assert.rejects(
    rpcClient(async () =>
      new Response(JSON.stringify({
        id: 1,
        error: {}
      }))
    )("eth_chainId", []),
    /RPC failed/
  )
);

test("changed anchor rejected", async () =>
  assert.rejects(
    fetchData(wallet, async (m, p) =>
      m === "eth_getBlockByNumber" &&
      p[0] !== "finalized"
        ? {
            ...header,
            hash: "0x" + "c".repeat(64)
          }
        : mock()(m, p)
    ),
    /Block changed/
  )
);
