import { z } from "zod";
import { formatTokenAmount, VCHF_DECIMALS, VCHF_TOKEN_ID } from "./concordium.js";

export const HitlModeSchema = z.enum(["VULNERABLE_EMAIL_OTP", "COUNTERSIGN_IHITL"]);
export type HitlMode = z.infer<typeof HitlModeSchema>;

export const AgentPolicySchema = z.object({
  agentDid: z.string().min(1),
  agentAccount: z.string().min(1),
  ownerAccount: z.string().min(1),
  tokenId: z.string().default(VCHF_TOKEN_ID),
  tokenDecimals: z.number().int().nonnegative().default(VCHF_DECIMALS),
  perTxCapMinor: z.string().regex(/^\d+$/),
  dailyCapMinor: z.string().regex(/^\d+$/),
  spentLast24hMinor: z.string().regex(/^\d+$/).default("0"),
  hitlMode: HitlModeSchema.default("COUNTERSIGN_IHITL"),
  frozen: z.boolean().default(false),
  requireCis8004: z.boolean().default(true),
  requireZkIdentity: z.boolean().default(true),
});

export type AgentPolicy = z.infer<typeof AgentPolicySchema>;

export type PolicyDecision =
  | "ALLOW_AUTONOMOUS"
  | "REQUIRE_IHITL"
  | "REQUIRE_EMAIL_OTP"
  | "DENY_FROZEN"
  | "DENY_UNVERIFIED_AGENT"
  | "DENY_MISSING_ZK_PROOF"
  | "DENY_UNSUPPORTED_TOKEN";

export interface PolicyEvaluationInput {
  policy: AgentPolicy;
  action: "X402_VCHF_PAYMENT" | "CAP_RAISE";
  tokenId: string;
  amountMinor: bigint;
  cis8004Verified: boolean;
  zkIdentityVerified: boolean;
}

export interface PolicyEvaluationResult {
  decision: PolicyDecision;
  code: string;
  reason: string;
}

export function evaluateSpendPolicy(input: PolicyEvaluationInput): PolicyEvaluationResult {
  const { policy, action, tokenId, amountMinor, cis8004Verified, zkIdentityVerified } = input;

  if (policy.frozen) {
    return {
      decision: "DENY_FROZEN",
      code: "ERR_AGENT_FROZEN",
      reason: "Agent has been emergency-frozen by its verified human owner.",
    };
  }

  if (policy.requireCis8004 && !cis8004Verified) {
    return {
      decision: "DENY_UNVERIFIED_AGENT",
      code: "ERR_CIS8004_UNVERIFIED",
      reason: "Agent is not verified in the Concordium CIS-8004 Agent Registry.",
    };
  }

  if (policy.requireZkIdentity && !zkIdentityVerified) {
    return {
      decision: "DENY_MISSING_ZK_PROOF",
      code: "ERR_ZK_IDENTITY_REQUIRED",
      reason: "Missing valid Concordium zero-knowledge identity/compliance attestation.",
    };
  }

  if (tokenId !== policy.tokenId) {
    return {
      decision: "DENY_UNSUPPORTED_TOKEN",
      code: "ERR_UNSUPPORTED_TOKEN",
      reason: `Expected regulated token ${policy.tokenId}, received ${tokenId}.`,
    };
  }

  // Raising a spending cap ALWAYS requires human approval (never autonomous)
  if (action === "CAP_RAISE") {
    if (policy.hitlMode === "VULNERABLE_EMAIL_OTP") {
      return {
        decision: "REQUIRE_EMAIL_OTP",
        code: "HITL_EMAIL_OTP_REQUIRED",
        reason: `Cap raise to ${formatTokenAmount(amountMinor, policy.tokenDecimals, policy.tokenId)} requires email OTP approval (vulnerable to agent inbox harvesting).`,
      };
    }
    return {
      decision: "REQUIRE_IHITL",
      code: "ERR_IHITL_HARDWARE_REQUIRED",
      reason: `Cap raise to ${formatTokenAmount(amountMinor, policy.tokenDecimals, policy.tokenId)} requires an inalienable hardware biometric Countersign receipt from the owner's isolated mobile device.`,
    };
  }

  const perTxCap = BigInt(policy.perTxCapMinor);
  const dailyCap = BigInt(policy.dailyCapMinor);
  const spent24h = BigInt(policy.spentLast24hMinor);

  const exceedsPerTx = amountMinor > perTxCap;
  const exceedsDaily = spent24h + amountMinor > dailyCap;

  if (exceedsPerTx || exceedsDaily) {
    const formattedAmount = formatTokenAmount(amountMinor, policy.tokenDecimals, policy.tokenId);
    const formattedCap = exceedsPerTx
      ? `per-tx cap (${formatTokenAmount(perTxCap, policy.tokenDecimals, policy.tokenId)})`
      : `24h cap (${formatTokenAmount(dailyCap, policy.tokenDecimals, policy.tokenId)})`;

    if (policy.hitlMode === "VULNERABLE_EMAIL_OTP") {
      return {
        decision: "REQUIRE_EMAIL_OTP",
        code: "HITL_EMAIL_OTP_REQUIRED",
        reason: `Payment of ${formattedAmount} exceeds ${formattedCap}; email OTP approval required.`,
      };
    }
    return {
      decision: "REQUIRE_IHITL",
      code: "ERR_IHITL_HARDWARE_REQUIRED",
      reason: `Payment of ${formattedAmount} exceeds ${formattedCap}; isolated mobile Countersign I-HITL biometric signature required.`,
    };
  }

  return {
    decision: "ALLOW_AUTONOMOUS",
    code: "AUTONOMOUS_WITHIN_POLICY",
    reason: `Payment of ${formatTokenAmount(amountMinor, policy.tokenDecimals, policy.tokenId)} is within autonomous policy bounds.`,
  };
}
