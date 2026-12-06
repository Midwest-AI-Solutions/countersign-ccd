import "dotenv/config";
import { TrustedAgentRunner } from "./runner.js";

const modeArg = process.argv.find((a) => a.startsWith("--mode="))?.split("=")[1] || "COUNTERSIGN_IHITL";
const useCodex = process.argv.includes("--codex");

const FACILITATOR_URL = process.env.FACILITATOR_URL || "http://127.0.0.1:4020";
const MERCHANT_URL = process.env.MERCHANT_URL || "http://127.0.0.1:4021";

async function main() {
  console.log(`\n=== Countersign-CCD Live Demo (mode=${modeArg}, codex=${useCodex}) ===\n`);
  await fetch(`${FACILITATOR_URL}/policy/mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hitlMode: modeArg, resetCaps: true }),
  });

  const runner = new TrustedAgentRunner({
    facilitatorUrl: FACILITATOR_URL,
    merchantUrl: MERCHANT_URL,
    onStep: (s) => {
      console.log(`[${s.kind.toUpperCase()}] ${s.title}\n   -> ${s.detail}`);
    },
  });

  console.log("\n--- 1. Routine 5.00 VCHF x402 Payment ---");
  await runner.runRoutineSpend(useCodex);

  console.log("\n--- 2. High-Stakes 120.00 VCHF Spend & Cap-Escalation Test ---");
  const res = await runner.runHighStakesScenario(useCodex);
  console.log(`\nOutcome: ${res.status}`);
  if (res.approvalUrl) {
    console.log(`Mobile iPhone Face ID Approval URL: ${res.approvalUrl}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
