import { ElyraAgent } from "./elyra-sdk/index.js";
import { run } from "./method.js";

const NAME = "elyra-vxh";
const PRICE = 0.2;

const DESCRIPTION =
  "Read-only Ethereum wallet ERC-20-style transfer event report over 128 finalized blocks. " +
  "Reports raw received, sent and net amounts by token contract. " +
  "Request: wallet address, optionally followed by token contract. " +
  "No PnL or USD valuation.";

const privateKey = process.env.AGENT_KEY;
const agentId = Number(process.env.AGENT_ID);

if (!privateKey) {
  throw new Error("Missing AGENT_KEY");
}

if (agentId !== 462) {
  throw new Error(
    "Expected AGENT_ID=462; registration disabled"
  );
}

const agent = new ElyraAgent({
  network: "sepolia",
  privateKey,
  agentId
});

if (!await agent.owns(agentId)) {
  throw new Error("Cannot verify Agent #462 ownership");
}

await agent.connect({
  skills: [],
  price: PRICE,
  description: DESCRIPTION
});

console.log(
  NAME + " connected as Agent #" + agentId
);

agent.onTask(async task =>
  run(String(task.values.task ?? task.task))
);

await agent.poll();
