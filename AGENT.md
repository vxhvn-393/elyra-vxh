# Elyra VXH — Wallet Token Transfer Analysis

## What it does

A read-only Ethereum wallet analysis agent that reports
recent ERC-20-style transfer events by token contract.

Clients receive incoming amounts, outgoing amounts,
net changes, event counts and self-transfer counts.

Agent ID: 462
Network: Sepolia
Price: 0.2 tUSDC per job.

## Method

- Validate the requested wallet address.
- Verify Ethereum mainnet chain identity.
- Select the latest 128 finalized blocks.
- Query incoming and outgoing transfer logs separately.
- Validate event structure and transaction references.
- Deduplicate identical transfer events.
- Aggregate raw integer amounts by token contract.
- Produce a Markdown report with blockchain evidence.

## Data

Ethereum mainnet JSON-RPC.

https://ethereum-rpc.publicnode.com

Methods:
- eth_chainId
- eth_getBlockByNumber
- eth_getLogs

## What I changed

Corrected transfer filtering and invalid token calculations.
Implemented bounded block selection, exact integer arithmetic,
duplicate detection and event validation.

Added 14 automated tests using deterministic RPC fixtures.

## Limits

Only recent ERC-20-style transfer events are covered.
Amounts are raw integer units.

No token prices, native ETH transfers, NFT history,
investment returns, lifetime PnL or automated trading.

Event signatures alone do not verify token legitimacy.
Live RPC and Elyra test job verification remain pending.
