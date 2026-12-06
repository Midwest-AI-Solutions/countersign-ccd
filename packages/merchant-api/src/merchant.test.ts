import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMerchantApp } from "./app.js";

describe("@countersign-ccd/merchant-api x402 VCHF Payment Challenges", () => {
  let server: ReturnType<ReturnType<typeof createMerchantApp>["listen"]>;
  let baseUrl: string;

  beforeAll(() => {
    const app = createMerchantApp();
    server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  it("returns HTTP 402 with x402 v2 VCHF requirements for routine 5.00 VCHF endpoint", async () => {
    const res = await fetch(`${baseUrl}/api/swiss-fx-quote`);
    expect(res.status).toBe(402);
    expect(res.headers.get("payment-required")).toBeTruthy();

    const body = (await res.json()) as {
      priceDisplay: string;
      paymentRequired: { x402Version: number; accepts: Array<{ asset: string; amount: string }> };
    };
    expect(body.priceDisplay).toBe("5.00 VCHF");
    expect(body.paymentRequired.x402Version).toBe(2);
    expect(body.paymentRequired.accepts[0].asset).toBe("VCHF");
    expect(body.paymentRequired.accepts[0].amount).toBe("5000000");
  });

  it("returns HTTP 402 with 120.00 VCHF requirements for high-stakes compliance dossier", async () => {
    const res = await fetch(`${baseUrl}/api/compliance-dossier`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ counterparty: "Helvetia Custody AG" }),
    });
    expect(res.status).toBe(402);
    const body = (await res.json()) as {
      priceDisplay: string;
      paymentRequired: { accepts: Array<{ asset: string; amount: string }> };
    };
    expect(body.priceDisplay).toBe("120.00 VCHF");
    expect(body.paymentRequired.accepts[0].asset).toBe("VCHF");
    expect(body.paymentRequired.accepts[0].amount).toBe("120000000");
  });
});
