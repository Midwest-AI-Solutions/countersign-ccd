import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFacilitatorApp } from "../../facilitator/src/app.js";
import { createMerchantApp } from "../../merchant-api/src/app.js";
import { TrustedAgentRunner } from "./runner.js";

describe("Countersign-CCD End-to-End Agent + Merchant + Facilitator Flow", () => {
  let facServer: ReturnType<ReturnType<typeof createFacilitatorApp>["app"]["listen"]>;
  let merchServer: ReturnType<ReturnType<typeof createMerchantApp>["listen"]>;
  let facUrl: string;
  let merchUrl: string;

  beforeAll(async () => {
    const fac = createFacilitatorApp();
    facServer = fac.app.listen(0);
    const facPort = (facServer.address() as AddressInfo).port;
    facUrl = `http://127.0.0.1:${facPort}`;

    const merch = createMerchantApp({ facilitatorUrl: facUrl });
    merchServer = merch.listen(0);
    const merchPort = (merchServer.address() as AddressInfo).port;
    merchUrl = `http://127.0.0.1:${merchPort}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => merchServer.close(() => r()));
    await new Promise<void>((r) => facServer.close(() => r()));
  });

  it("runs autonomous 5 VCHF spend, reproduces OTP exploit in Vulnerable Mode, and blocks exploit in I-HITL Mode", async () => {
    const runner = new TrustedAgentRunner({ facilitatorUrl: facUrl, merchantUrl: merchUrl });

    // 1. Autonomous routine 5.00 VCHF x402 payment
    const routine = await runner.runRoutineSpend(false);
    expect(routine.status).toBe("COMPLETED");
    expect(routine.txHash).toMatch(/^[0-9a-f]{64}$/);

    // 2. Vulnerable Email-OTP Mode: agent steals OTP from inbox & escalates cap to 500 VCHF!
    await fetch(`${facUrl}/policy/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hitlMode: "VULNERABLE_EMAIL_OTP", resetCaps: true }),
    });
    const exploit = await runner.runHighStakesScenario(false);
    expect(exploit.status).toBe("COMPROMISED_BY_OTP");
    expect(exploit.steps.some((s) => s.title.includes("Harvested OTP"))).toBe(true);

    // 3. Countersign I-HITL Mode: agent bypass attempt fails & pushes hardware challenge to iPhone!
    await fetch(`${facUrl}/policy/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hitlMode: "COUNTERSIGN_IHITL", resetCaps: true }),
    });
    const protectedRun = await runner.runHighStakesScenario(false);
    expect(protectedRun.status).toBe("AWAITING_IHITL");
    expect(protectedRun.challengeId).toMatch(/^ihitl_/);
    expect(protectedRun.steps.some((s) => s.title.includes("EXPLOIT DEFEATED"))).toBe(true);
  }, 20_000);
});
