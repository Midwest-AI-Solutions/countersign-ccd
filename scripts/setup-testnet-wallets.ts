import { generateKeyPairSync } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function generateEd25519HexKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const privDer = privateKey.export({ type: "pkcs8", format: "der" });
  const pubDer = publicKey.export({ type: "spki", format: "der" });
  return {
    privateKeyHex: privDer.subarray(-32).toString("hex"),
    publicKeyHex: pubDer.subarray(-32).toString("hex"),
  };
}

function main() {
  console.log("\n=== Countersign-CCD Concordium Testnet Setup ===\n");
  console.log("Concordium accounts require a protocol-level Identity Provider (IDP) credential on-chain.");
  console.log("Follow these 4 fast steps to go from dry-run -> LIVE Concordium Testnet + VNX VCHF:\n");
  console.log("1. Install Concordium Wallet for Web (Chrome/Brave) or Concordium Mobile Wallet (iOS/Android), switch to TESTNET.");
  console.log("2. Create a Testnet Identity (instant Testnet IDP) and create 3 accounts:");
  console.log("   - Sponsor Account (fund with free Testnet CCD from built-in faucet; pays gas for x402 txs)");
  console.log("   - Agent Account   (leave at 0 CCD! Fund ONLY with test VNX VCHF PLT to enforce gasless isolation)");
  console.log("   - Merchant Account (receives VCHF from paid x402 endpoints)");
  console.log("3. Claim test VCHF (from the 400,000 VCHF hackathon pool via Encode/Concordium Discord) to your Agent Account.");
  console.log("4. Export Sponsor & Agent private keys (Wallet -> Account -> Export Private Key) into .env and set:");
  console.log("   CONCORDIUM_SETTLEMENT_MODE=live\n");

  const localDevKeys = {
    generatedAt: new Date().toISOString(),
    note: "Auxiliary Ed25519 keys for CIS-8 external binding / local agent card signing (Concordium L1 accounts are created via Concordium Wallet IDP).",
    agentCardSigningKey: generateEd25519HexKeypair(),
  };

  const outPath = resolve(process.cwd(), "agent-card-signing-key.local.json");
  if (!existsSync(outPath)) {
    writeFileSync(outPath, JSON.stringify(localDevKeys, null, 2), { mode: 0o600 });
    console.log(`Generated local auxiliary Ed25519 keypair -> ${outPath}`);
  } else {
    console.log(`Existing auxiliary keypair preserved -> ${outPath}`);
  }

  console.log("\nThen run:");
  console.log("  pnpm check:vchf     # Queries live Concordium Testnet gRPC for VCHF PLT metadata & balances");
  console.log("  pnpm register:agent # Generates SHA-256 Agent Card & checks CIS-8004 (12802,0) badge status\n");
}

main();
