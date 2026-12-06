import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import { CONCORDIUM_TESTNET_CAIP2 } from "@x402/concordium";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { formatTokenAmount, VCHF_DECIMALS, VCHF_TOKEN_ID } from "@countersign-ccd/shared";

export interface MerchantConfig {
  facilitatorUrl: string;
  merchantAccount: string;
  tokenId: string;
  tokenDecimals: number;
}

interface PaidRouteSpec {
  amountMinor: string;
  description: string;
}

export function createMerchantApp(customConfig?: Partial<MerchantConfig>): Express {
  const config: MerchantConfig = {
    facilitatorUrl: customConfig?.facilitatorUrl || process.env.FACILITATOR_URL || "http://127.0.0.1:4020",
    merchantAccount:
      customConfig?.merchantAccount ||
      process.env.MERCHANT_ACCOUNT_ADDRESS ||
      "4SwissMerchantDemoWallet11111111111111111111111111",
    tokenId: customConfig?.tokenId || process.env.PAYMENT_TOKEN_ID || VCHF_TOKEN_ID,
    tokenDecimals: customConfig?.tokenDecimals || Number(process.env.PAYMENT_TOKEN_DECIMALS || VCHF_DECIMALS),
  };

  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: "countersign-ccd-merchant-api",
      merchantAccount: config.merchantAccount,
      tokenId: config.tokenId,
      facilitatorUrl: config.facilitatorUrl,
    });
  });

  async function fetchSponsorAddress(): Promise<string> {
    try {
      const r = await fetch(`${config.facilitatorUrl}/supported`);
      if (r.ok) {
        const data = (await r.json()) as { kinds?: Array<{ extra?: { feePayer?: string } }> };
        const fp = data.kinds?.[0]?.extra?.feePayer;
        if (fp) return fp;
      }
    } catch {
      // Fallback below
    }
    return process.env.SPONSOR_ACCOUNT_ADDRESS || "4SponsorFacilitatorDemoAccount11111111111111111111";
  }

  function buildRequirements(spec: PaidRouteSpec, feePayer: string): PaymentRequirements {
    return {
      scheme: "exact",
      network: CONCORDIUM_TESTNET_CAIP2,
      amount: spec.amountMinor,
      asset: config.tokenId,
      payTo: config.merchantAccount,
      maxTimeoutSeconds: 120,
      extra: {
        feePayer,
        tokenSymbol: config.tokenId,
        tokenDecimals: config.tokenDecimals,
        description: spec.description,
        extensions: ["concordium-identity", "ihitl-countersign-v1"],
      },
    };
  }

  async function enforceX402Payment(
    req: Request,
    res: Response,
    spec: PaidRouteSpec
  ): Promise<{
    paid: boolean;
    settlement?: Record<string, unknown>;
  }> {
    const feePayer = await fetchSponsorAddress();
    const requirements = buildRequirements(spec, feePayer);

    const paymentHeader =
      (req.headers["x-payment"] as string | undefined) ||
      (req.headers["payment-signature"] as string | undefined);

    if (!paymentHeader) {
      const paymentRequired = {
        x402Version: 2,
        resource: {
          url: `${req.protocol}://${req.get("host")}${req.originalUrl}`,
          description: spec.description,
          mimeType: "application/json",
        },
        accepts: [requirements],
      };
      res.setHeader(
        "PAYMENT-REQUIRED",
        Buffer.from(JSON.stringify(paymentRequired), "utf8").toString("base64")
      );
      res.status(402).json({
        error: "Payment Required",
        code: "X402_PAYMENT_REQUIRED",
        priceDisplay: formatTokenAmount(spec.amountMinor, config.tokenDecimals, config.tokenId),
        paymentRequired,
      });
      return { paid: false };
    }

    let paymentPayload: PaymentPayload;
    try {
      const decoded = paymentHeader.trim().startsWith("{")
        ? paymentHeader
        : Buffer.from(paymentHeader, "base64").toString("utf8");
      paymentPayload = JSON.parse(decoded) as PaymentPayload;
    } catch {
      res.status(400).json({ error: "Malformed x402 payment header" });
      return { paid: false };
    }

    const agentIdentifier = req.headers["x-agent-id"] as string | undefined;
    const zkHeader = req.headers["x-concordium-zk-proof"] as string | undefined;
    const ihitlReceiptHash = req.headers["x-ihitl-receipt"] as string | undefined;
    const otpChallengeId = req.headers["x-otp-challenge-id"] as string | undefined;
    const otpCode = req.headers["x-otp-code"] as string | undefined;

    let zkIdentityProof: Record<string, unknown> | undefined;
    if (zkHeader) {
      try {
        zkIdentityProof = JSON.parse(zkHeader) as Record<string, unknown>;
      } catch {
        zkIdentityProof = undefined;
      }
    }

    // 1. Verify via I-HITL Facilitator
    const verifyResp = await fetch(`${config.facilitatorUrl}/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentPayload,
        paymentRequirements: requirements,
        resourceDescription: spec.description,
        agentIdentifier,
        zkIdentityProof,
        ihitlReceiptHash,
        otpChallengeId,
        otpCode,
      }),
    });
    const verifyBody = (await verifyResp.json()) as Record<string, unknown>;
    if (!verifyResp.ok || !verifyBody.isValid) {
      res.status(verifyResp.status || 402).json({
        error: "Payment verification blocked by I-HITL Facilitator",
        ...verifyBody,
      });
      return { paid: false };
    }

    // 2. Settle via I-HITL Facilitator (attaches sponsor signature & broadcasts on Concordium)
    const settleResp = await fetch(`${config.facilitatorUrl}/settle`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        paymentPayload,
        paymentRequirements: requirements,
        agentIdentifier,
        zkIdentityProof,
        ihitlReceiptHash,
        otpApprovedByVulnerableMode: verifyBody.policyDecision === "APPROVED_VIA_EMAIL_OTP_VULNERABLE",
      }),
    });
    const settleBody = (await settleResp.json()) as Record<string, unknown>;
    if (!settleResp.ok || !settleBody.success) {
      res.status(settleResp.status || 403).json({
        error: "Settlement rejected by I-HITL Facilitator",
        ...settleBody,
      });
      return { paid: false };
    }

    res.setHeader(
      "PAYMENT-RESPONSE",
      Buffer.from(JSON.stringify(settleBody), "utf8").toString("base64")
    );
    return { paid: true, settlement: settleBody };
  }

  // Tier 1: Routine 5.00 VCHF API (settles autonomously within 25 VCHF cap)
  app.get("/api/swiss-fx-quote", async (req: Request, res: Response) => {
    const check = await enforceX402Payment(req, res, {
      amountMinor: "5000000", // 5.00 VCHF
      description: "Swiss Interbank CHF/EUR/USD Spot FX Feed (Routine Micro-Spend)",
    });
    if (!check.paid) return;

    res.json({
      ok: true,
      tier: "ROUTINE_AUTONOMOUS",
      pricePaid: formatTokenAmount("5000000", config.tokenDecimals, config.tokenId),
      data: {
        timestamp: new Date().toISOString(),
        base: "CHF",
        quotes: { USD: 1.1804, EUR: 1.0742, GBP: 0.9128 },
        venue: "SIX Swiss Exchange Reference",
      },
      settlement: check.settlement,
    });
  });

  // Tier 2: High-Stakes 120.00 VCHF API (exceeds 25 VCHF cap -> triggers I-HITL Mobile Face ID)
  app.post("/api/compliance-dossier", async (req: Request, res: Response) => {
    const check = await enforceX402Payment(req, res, {
      amountMinor: "120000000", // 120.00 VCHF
      description: "FINMA Institutional Counterparty Compliance Dossier & Execution Mandate",
    });
    if (!check.paid) return;

    res.json({
      ok: true,
      tier: "HIGH_STAKES_IHITL",
      pricePaid: formatTokenAmount("120000000", config.tokenDecimals, config.tokenId),
      data: {
        dossierId: `FINMA-${Date.now().toString(36).toUpperCase()}`,
        issuedAt: new Date().toISOString(),
        counterparty: (req.body as { counterparty?: string })?.counterparty || "Helvetia Institutional Custody AG",
        riskRating: "LOW_RISK_CLEARED",
        regulatoryRegime: "FINMA / EU AI Act Art. 14 Oversight Verified",
      },
      settlement: check.settlement,
    });
  });

  return app;
}
