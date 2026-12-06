import { describe, expect, it } from "vitest";
import {
  computeAuditEventHash,
  computeIntentHashHex,
  computePayloadSha256Hex,
  computeReceiptHash,
  encodeIhitlMemo,
  evaluateSpendPolicy,
  formatTokenAmount,
  GENESIS_AUDIT_HASH,
  parseIhitlMemo,
  parseTokenAmountToMinor,
  verifyAuditChain,
  type AgentPolicy,
  type CanonicalIhitlIntent,
  type EuAiActAuditEvent,
} from "./index.js";

const BASE_POLICY: AgentPolicy = {
  agentDid: "did:ccd:testnet:agent:demo-001",
  agentAccount: "4AGENTACCOUNT1111111111111111111111111111111111111",
  ownerAccount: "3OWNERACCOUNT1111111111111111111111111111111111111",
  tokenId: "VCHF",
  tokenDecimals: 6,
  perTxCapMinor: "25000000", // 25.00 VCHF
  dailyCapMinor: "100000000", // 100.00 VCHF
  spentLast24hMinor: "0",
  hitlMode: "COUNTERSIGN_IHITL",
  frozen: false,
  requireCis8004: true,
  requireZkIdentity: true,
};

describe("@countersign-ccd/shared", () => {
  it("formats and parses VCHF minor units accurately", () => {
    expect(parseTokenAmountToMinor("25.5")).toBe(25_500_000n);
    expect(formatTokenAmount(25_500_000n)).toBe("25.50 VCHF");
    expect(formatTokenAmount("120000000")).toBe("120.00 VCHF");
  });

  it("computes deterministic intent hashes independent of key order", () => {
    const payloadHash = computePayloadSha256Hex("partial-concordium-tx-bytes");
    const intentA: CanonicalIhitlIntent = {
      v: 1,
      network: "concordium:testnet",
      action: "X402_VCHF_PAYMENT",
      agentDid: BASE_POLICY.agentDid,
      ownerAccount: BASE_POLICY.ownerAccount,
      senderAccount: BASE_POLICY.agentAccount,
      recipientAccount: "4MERCHANT11111111111111111111111111111111111111111",
      tokenId: "VCHF",
      amountMinor: "120000000",
      resourceDescription: "Swiss Compliance Dossier",
      txPayloadHash: payloadHash,
      challengeNonce: "0123456789abcdef0123456789abcdef",
      expiresAt: 1796600000,
    };
    const intentB = {
      expiresAt: 1796600000,
      challengeNonce: "0123456789abcdef0123456789abcdef",
      txPayloadHash: payloadHash,
      resourceDescription: "Swiss Compliance Dossier",
      amountMinor: "120000000",
      tokenId: "VCHF",
      recipientAccount: "4MERCHANT11111111111111111111111111111111111111111",
      senderAccount: BASE_POLICY.agentAccount,
      ownerAccount: BASE_POLICY.ownerAccount,
      agentDid: BASE_POLICY.agentDid,
      action: "X402_VCHF_PAYMENT" as const,
      network: "concordium:testnet",
      v: 1 as const,
    };
    expect(computeIntentHashHex(intentA)).toBe(computeIntentHashHex(intentB));

    const modifiedAmount = { ...intentA, amountMinor: "120000001" };
    expect(computeIntentHashHex(modifiedAmount)).not.toBe(computeIntentHashHex(intentA));
  });

  it("encodes and parses compact Concordium PLT memos under 256 bytes", () => {
    const receiptHash = computeReceiptHash("a".repeat(64), "sig_b64", "auth_b64");
    const memo = encodeIhitlMemo(receiptHash);
    expect(Buffer.byteLength(memo, "utf8")).toBeLessThan(64);
    expect(parseIhitlMemo(memo)).toEqual({
      version: "v1",
      receiptPrefix: receiptHash.slice(0, 32),
    });
  });

  it("enforces exact VCHF policy boundaries and HITL modes", () => {
    const underCap = evaluateSpendPolicy({
      policy: BASE_POLICY,
      action: "X402_VCHF_PAYMENT",
      tokenId: "VCHF",
      amountMinor: 25_000_000n,
      cis8004Verified: true,
      zkIdentityVerified: true,
    });
    expect(underCap.decision).toBe("ALLOW_AUTONOMOUS");

    const overCap = evaluateSpendPolicy({
      policy: BASE_POLICY,
      action: "X402_VCHF_PAYMENT",
      tokenId: "VCHF",
      amountMinor: 25_000_001n,
      cis8004Verified: true,
      zkIdentityVerified: true,
    });
    expect(overCap.decision).toBe("REQUIRE_IHITL");

    const capRaiseVulnerable = evaluateSpendPolicy({
      policy: { ...BASE_POLICY, hitlMode: "VULNERABLE_EMAIL_OTP" },
      action: "CAP_RAISE",
      tokenId: "VCHF",
      amountMinor: 500_000_000n,
      cis8004Verified: true,
      zkIdentityVerified: true,
    });
    expect(capRaiseVulnerable.decision).toBe("REQUIRE_EMAIL_OTP");

    const unverified = evaluateSpendPolicy({
      policy: BASE_POLICY,
      action: "X402_VCHF_PAYMENT",
      tokenId: "VCHF",
      amountMinor: 5_000_000n,
      cis8004Verified: false,
      zkIdentityVerified: true,
    });
    expect(unverified.decision).toBe("DENY_UNVERIFIED_AGENT");
  });

  it("verifies and detects tampering in the EU AI Act audit hash chain", () => {
    const unsigned1 = {
      seq: 1,
      eventId: "evt-1",
      timestamp: "2026-12-06T00:00:00.000Z",
      framework: "EU_AI_ACT_ART12_ART14" as const,
      agentDid: BASE_POLICY.agentDid,
      cis8004Verified: true,
      zkIdentityProofHash: "b".repeat(64),
      actionType: "X402_VCHF_PAYMENT" as const,
      hitlMode: "COUNTERSIGN_IHITL" as const,
      tokenId: "VCHF",
      amountMinor: "5000000",
      recipientAccount: "4MERCHANT",
      decision: "ALLOW_AUTONOMOUS",
      detail: "Autonomous 5 VCHF payment",
      ihitlReceiptHash: null,
      webauthnCredentialId: null,
      concordiumTxHash: "c".repeat(64),
      explorerUrl: "https://testnet.ccdexplorer.io/transaction/" + "c".repeat(64),
      prevEventHash: GENESIS_AUDIT_HASH,
    };
    const e1: EuAiActAuditEvent = { ...unsigned1, eventHash: computeAuditEventHash(unsigned1) };

    const unsigned2 = {
      ...unsigned1,
      seq: 2,
      eventId: "evt-2",
      amountMinor: "120000000",
      decision: "IHITL_APPROVED",
      prevEventHash: e1.eventHash,
    };
    const e2: EuAiActAuditEvent = { ...unsigned2, eventHash: computeAuditEventHash(unsigned2) };

    expect(verifyAuditChain([e1, e2])).toEqual({ valid: true, checkedCount: 2 });

    const tampered = [e1, { ...e2, amountMinor: "999999999" }];
    const check = verifyAuditChain(tampered);
    expect(check.valid).toBe(false);
    expect(check.brokenAtSeq).toBe(2);
  });
});
