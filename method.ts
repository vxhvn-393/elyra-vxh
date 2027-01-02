import { fetchData, type Rpc } from "./data.js";
import { render } from "./report.js";

export async function run(
  request: string,
  rpc?: Rpc
): Promise<string> {
  const d = await fetchData(request, rpc);

  type Totals = {
    received: bigint;
    sent: bigint;
    self: number;
    count: number;
  };

  const byToken = new Map<string, Totals>();

  for (const t of d.transfers) {
    const totals = byToken.get(t.token) ?? {
      received: 0n,
      sent: 0n,
      self: 0,
      count: 0
    };

    totals.count++;

    if (t.from === d.wallet && t.to === d.wallet) {
      totals.self++;
    } else if (t.to === d.wallet) {
      totals.received += t.amount;
    } else {
      totals.sent += t.amount;
    }

    byToken.set(t.token, totals);
  }

  if (byToken.size > 10) {
    throw new Error(
      "Too many token contracts; retry with a token address"
    );
  }

  const points = [
    "Wallet: " + d.wallet,
    "Blocks: " + d.start + " to " + d.end + " inclusive",
    "Finalized block time: " + d.anchor,
    "Unique ERC-20-style events: " + d.transfers.length,
    "Skipped four-topic log observations: " + d.skipped,
  ];

  const evidence = [
    "Ethereum mainnet",
    d.hash,
    "eth_getBlockByNumber",
    "eth_getLogs",
    "Event layout filter"
  ];

  for (
    const [token, t] of [...byToken].sort(
      ([a], [b]) => a.localeCompare(b)
    )
  ) {
    points.push(
      token +
      " | events=" + t.count +
      " | received raw=" + t.received +
      " | sent raw=" + t.sent +
      " | net raw=" + (t.received - t.sent) +
      " | self=" + t.self
    );

    evidence.push(
      "Transfer logs for " + token
    );
  }

  points.push(
    "Amounts are raw integer units, not USD or token-decimal values. " +
    "No ETH transfers, holdings, PnL, NFT history or lifetime performance. " +
    "Events are not proof of token legitimacy."
  );

  evidence.push(
    "Scope: bounded ERC-20-style event report"
  );

  return render({
    title: "Recent wallet token transfer report",
    points,
    evidence
  });
}
