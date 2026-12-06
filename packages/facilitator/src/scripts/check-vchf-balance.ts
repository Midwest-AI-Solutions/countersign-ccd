import "dotenv/config";
import { credentials } from "@grpc/grpc-js";
import { AccountAddress } from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient } from "@concordium/web-sdk/nodejs";
import { TokenId } from "@concordium/web-sdk/plt";
import {
  CONCORDIUM_TESTNET_GRPC_HOST,
  CONCORDIUM_TESTNET_GRPC_PORT,
  formatTokenAmount,
  VCHF_TOKEN_ID,
} from "@countersign-ccd/shared";

async function main() {
  const host = process.env.CONCORDIUM_GRPC_HOST || CONCORDIUM_TESTNET_GRPC_HOST;
  const port = Number(process.env.CONCORDIUM_GRPC_PORT || CONCORDIUM_TESTNET_GRPC_PORT);
  const tokenSymbol = process.env.PAYMENT_TOKEN_ID || VCHF_TOKEN_ID;

  console.log(`\nConnecting to Concordium Testnet gRPC (${host}:${port})...`);
  const client = new ConcordiumGRPCNodeClient(host, port, credentials.createSsl());

  const consensus = await client.getConsensusStatus();
  console.log(`Connected! Finalized block height: ${consensus.lastFinalizedBlockHeight.toString()}`);

  try {
    const tokenId = TokenId.fromString(tokenSymbol);
    const info = await client.getTokenInfo(tokenId);
    console.log(`\nPLT Token Found on Concordium Testnet:`);
    console.log(`  Token ID:     ${info.id.toString()}`);
    console.log(`  Decimals:     ${info.state.decimals}`);
    console.log(`  Total Supply: ${formatTokenAmount(info.state.totalSupply.value, info.state.decimals, tokenSymbol)}`);
  } catch (err) {
    console.log(`\nCould not query PLT "${tokenSymbol}" directly: ${(err as Error).message}`);
    console.log("Check available testnet PLT IDs on https://ccdexplorer.io/testnet");
  }

  for (const [label, addr] of [
    ["SPONSOR", process.env.SPONSOR_ACCOUNT_ADDRESS],
    ["AGENT", process.env.AGENT_ACCOUNT_ADDRESS],
    ["MERCHANT", process.env.MERCHANT_ACCOUNT_ADDRESS],
  ] as const) {
    if (!addr || addr.includes("Demo")) continue;
    try {
      const info = await client.getAccountInfo(AccountAddress.fromBase58(addr));
      const ccd = Number(info.accountAmount.microCcdAmount) / 1e6;
      console.log(`\n[${label}] ${addr}`);
      console.log(`  CCD Balance: ${ccd.toFixed(6)} CCD`);
      const tokens = (info as { accountTokens?: Array<{ id: { toString(): string }; state: { balance: { value: bigint; decimals: number }; moduleState?: unknown } }> }).accountTokens ?? [];
      if (tokens.length === 0) {
        console.log(`  PLT Tokens:  (none)`);
      } else {
        for (const t of tokens) {
          console.log(
            `  PLT Token:   ${t.id.toString()} = ${formatTokenAmount(t.state.balance.value, t.state.balance.decimals, t.id.toString())}`
          );
        }
      }
    } catch (err) {
      console.log(`\n[${label}] ${addr} -> lookup error: ${(err as Error).message}`);
    }
  }
}

main().catch((err) => {
  console.error("Failed to query Concordium Testnet:", err);
  process.exit(1);
});
