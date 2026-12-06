import { createHash } from "node:crypto";
import { z } from "zod";
import { canonicalizeJson } from "./intent.js";
import { HitlModeSchema } from "./policy.js";

export const EuAiActAuditEventSchema = z.object({
  seq: z.number().int().positive(),
  eventId: z.string().min(1),
  timestamp: z.string().datetime(),
  framework: z.literal("EU_AI_ACT_ART12_ART14"),
  agentDid: z.string().min(1),
  cis8004Verified: z.boolean(),
  zkIdentityProofHash: z.string().nullable(),
  actionType: z.enum([
    "X402_VCHF_PAYMENT",
    "CAP_RAISE",
    "ATTACK_BLOCKED",
    "IHITL_CHALLENGE_CREATED",
    "IHITL_APPROVED",
    "IHITL_REJECTED",
    "AGENT_FROZEN",
    "DEVICE_ENROLLED",
  ]),
  hitlMode: HitlModeSchema,
  tokenId: z.string(),
  amountMinor: z.string(),
  recipientAccount: z.string().nullable(),
  decision: z.string(),
  detail: z.string(),
  ihitlReceiptHash: z.string().nullable(),
  webauthnCredentialId: z.string().nullable(),
  concordiumTxHash: z.string().nullable(),
  explorerUrl: z.string().nullable(),
  prevEventHash: z.string(),
  eventHash: z.string(),
});

export type EuAiActAuditEvent = z.infer<typeof EuAiActAuditEventSchema>;
export type UnsignedAuditEvent = Omit<EuAiActAuditEvent, "eventHash">;

export const GENESIS_AUDIT_HASH = "0".repeat(64);

export function computeAuditEventHash(event: UnsignedAuditEvent): string {
  const canonical = canonicalizeJson(event);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function verifyAuditChain(events: EuAiActAuditEvent[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
  error?: string;
} {
  let expectedPrev = GENESIS_AUDIT_HASH;
  for (const event of events) {
    if (event.prevEventHash !== expectedPrev) {
      return {
        valid: false,
        checkedCount: event.seq,
        brokenAtSeq: event.seq,
        error: `prevEventHash mismatch at seq ${event.seq}`,
      };
    }
    const { eventHash, ...unsigned } = event;
    const recomputed = computeAuditEventHash(unsigned);
    if (recomputed !== eventHash) {
      return {
        valid: false,
        checkedCount: event.seq,
        brokenAtSeq: event.seq,
        error: `eventHash mismatch at seq ${event.seq}`,
      };
    }
    expectedPrev = eventHash;
  }
  return { valid: true, checkedCount: events.length };
}
