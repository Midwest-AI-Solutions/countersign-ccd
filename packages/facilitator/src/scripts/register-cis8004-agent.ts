import "dotenv/config";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildBadgeCheckUrl,
  buildCcdExplorerContractUrl,
  CIS_8004_TESTNET_INDEX,
  CIS_8004_TESTNET_SUBINDEX,
  computePayloadSha256Hex,
} from "@countersign-ccd/shared";

async function main() {
  const agentAccount =
    process.env.AGENT_ACCOUNT_ADDRESS || "4AgentTreasuryDemoWallet11111111111111111111111111";
  const ownerAccount =
    process.env.HUMAN_OWNER_ACCOUNT_ADDRESS || "3SwissHumanOwnerAccount11111111111111111111111111";
  const publicBase = process.env.PUBLIC_APPROVER_BASE_URL || "http://localhost:3000";

  const agentCard = {
    schema: "https://concordium.com/schemas/cis-8004-agent-card/v1.json",
    name: "Countersign-CCD Treasury Agent",
    description:
      "Verified AI treasury agent executing gas-sponsored VNX VCHF x402 payments protected by Inalienable Human-in-the-Loop (I-HITL) hardware biometric countersignatures.",
    version: "1.0.0",
    network: "concordium:testnet",
    agentAccount,
    ownerAccount,
    protocols: ["x402", "cis-8004", "erc-8004-compatible", "ihitl-countersign-v1"],
    supportedTokens: ["VCHF"],
    security: {
      paperReference: "arXiv:2610.35835 (I-HITL: Inalienable Human-in-the-Loop)",
      autonomousPerTxCapVchf: "25.00",
      hardwareOversightRequired: true,
      euAiActAudit: ["Article 12", "Article 14"],
    },
    endpoints: {
      approverPwa: `${publicBase}/approve`,
      auditExport: `${publicBase}/api/facilitator/audit/export`,
    },
  };

  const jsonText = JSON.stringify(agentCard, null, 2);
  const sha256Hash = computePayloadSha256Hex(jsonText);
  const repoRoot = resolve(import.meta.dirname, "../../../..");
  const outPath = resolve(repoRoot, "apps/web/public/agent-card.json");
  writeFileSync(outPath, jsonText, "utf8");

  console.log("\n=== CIS-8004 Agent Card Generated ===");
  console.log(`File:          ${outPath}`);
  console.log(`SHA-256 Hash:  ${sha256Hash}`);
  console.log(
    `CIS-8004 Testnet Contract: ${CIS_8004_TESTNET_INDEX.toString()},${CIS_8004_TESTNET_SUBINDEX.toString()} (${buildCcdExplorerContractUrl(
      CIS_8004_TESTNET_INDEX,
      CIS_8004_TESTNET_SUBINDEX,
      "testnet"
    )})`
  );

  const badgeUrl = buildBadgeCheckUrl(process.env.AGENT_CIS8004_ID || agentAccount);
  console.log(`\nChecking live Concordium Agent Registry MCP badge API:\n  GET ${badgeUrl}`);
  try {
    const res = await fetch(badgeUrl);
    const body = await res.text();
    console.log(`  Status: ${res.status}`);
    console.log(`  Body:   ${body}\n`);
  } catch (err) {
    console.log(`  Network check failed: ${(err as Error).message}\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
