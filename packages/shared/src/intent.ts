import { createHash } from "node:crypto";
import { z } from "zod";

export const IhitlActionTypeSchema = z.enum(["X402_VCHF_PAYMENT", "CAP_RAISE"]);
export type IhitlActionType = z.infer<typeof IhitlActionTypeSchema>;

export const CanonicalIhitlIntentSchema = z.object({
  v: z.literal(1),
  network: z.string().min(1),
  action: IhitlActionTypeSchema,
  agentDid: z.string().min(1),
  ownerAccount: z.string().min(1),
  senderAccount: z.string().min(1),
  recipientAccount: z.string().min(1),
  tokenId: z.string().min(1),
  amountMinor: z.string().regex(/^\d+$/),
  resourceDescription: z.string().min(1).max(240),
  txPayloadHash: z.string().regex(/^[0-9a-f]{64}$/),
  challengeNonce: z.string().regex(/^[0-9a-f]{32}$/),
  expiresAt: z.number().int().positive(),
});

export type CanonicalIhitlIntent = z.infer<typeof CanonicalIhitlIntentSchema>;

export const IhitlReceiptSchema = z.object({
  challengeId: z.string().min(1),
  intentHashHex: z.string().regex(/^[0-9a-f]{64}$/),
  receiptHashHex: z.string().regex(/^[0-9a-f]{64}$/),
  txPayloadHash: z.string().regex(/^[0-9a-f]{64}$/),
  credentialId: z.string().min(1),
  userVerified: z.literal(true),
  signCount: z.number().int().nonnegative(),
  approvedAt: z.string().datetime(),
  expiresAt: z.number().int().positive(),
  memo: z.string().min(1),
});

export type IhitlReceipt = z.infer<typeof IhitlReceiptSchema>;

/**
 * Deterministic RFC-8785-style canonical JSON serialization with recursively sorted object keys.
 * Guarantees identical SHA-256 intent digests across Facilitator, Agent, and Mobile Approver.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const pairs = sortedKeys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`);
  return `{${pairs.join(",")}}`;
}

export function computePayloadSha256Hex(input: string | Uint8Array): string {
  const hash = createHash("sha256");
  hash.update(input);
  return hash.digest("hex");
}

export function computeIntentHash(intent: CanonicalIhitlIntent): Buffer {
  const validated = CanonicalIhitlIntentSchema.parse(intent);
  const canonical = canonicalizeJson(validated);
  return createHash("sha256").update(canonical, "utf8").digest();
}

export function computeIntentHashHex(intent: CanonicalIhitlIntent): string {
  return computeIntentHash(intent).toString("hex");
}

export function computeIntentHashBase64Url(intent: CanonicalIhitlIntent): string {
  return computeIntentHash(intent).toString("base64url");
}

export function computeReceiptHash(
  intentHashHex: string,
  signatureBase64Url: string,
  authenticatorDataBase64Url: string
): string {
  return createHash("sha256")
    .update(`${intentHashHex}|${signatureBase64Url}|${authenticatorDataBase64Url}`, "utf8")
    .digest("hex");
}

const MEMO_PREFIX = "ihitl:v1:";

/**
 * Encodes a tamper-evident Countersign receipt anchor for a Concordium PLT transfer memo.
 * Concordium native memos allow up to 256 bytes; this compact format uses 41 ASCII bytes.
 */
export function encodeIhitlMemo(receiptHashHex: string): string {
  if (!/^[0-9a-f]{64}$/.test(receiptHashHex)) {
    throw new Error("receiptHashHex must be a 64-char lowercase hex SHA-256 digest");
  }
  return `${MEMO_PREFIX}${receiptHashHex.slice(0, 32)}`;
}

export function parseIhitlMemo(memo: string): { version: string; receiptPrefix: string } | null {
  const trimmed = memo.trim();
  if (!trimmed.startsWith(MEMO_PREFIX)) {
    return null;
  }
  const receiptPrefix = trimmed.slice(MEMO_PREFIX.length);
  if (!/^[0-9a-f]{32}$/.test(receiptPrefix)) {
    return null;
  }
  return { version: "v1", receiptPrefix };
}
