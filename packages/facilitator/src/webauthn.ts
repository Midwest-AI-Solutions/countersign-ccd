import { randomBytes, randomUUID } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticatorTransport,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  computeIntentHashBase64Url,
  computeIntentHashHex,
  computeReceiptHash,
  encodeIhitlMemo,
  type CanonicalIhitlIntent,
  type IhitlReceipt,
} from "@countersign-ccd/shared";
import type { AuditAndStateStore, StoredWebAuthnDevice } from "./audit-store.js";

export interface PendingIhitlChallenge {
  challengeId: string;
  intent: CanonicalIhitlIntent;
  intentHashHex: string;
  intentHashBase64Url: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  createdAt: string;
  receipt?: IhitlReceipt;
}

export interface RpContext {
  rpName: string;
  rpID: string;
  origin: string;
}

/**
 * Resolves the WebAuthn Relying Party context from the incoming HTTP Origin header.
 * Automatically supports localhost AND HTTPS tunnels (trycloudflare.com, ngrok, tailscale)
 * so real iPhone Face ID works out-of-the-box without editing .env files.
 */
export function resolveRpContext(
  requestOrigin?: string,
  fallbackOrigin = process.env.WEBAUTHN_ORIGIN || "http://localhost:3000",
  rpName = process.env.WEBAUTHN_RP_NAME || "Countersign-CCD"
): RpContext {
  const candidate = requestOrigin && /^https?:\/\//.test(requestOrigin) ? requestOrigin : fallbackOrigin;
  try {
    const parsed = new URL(candidate);
    return {
      rpName,
      rpID: parsed.hostname,
      origin: parsed.origin,
    };
  } catch {
    return {
      rpName,
      rpID: process.env.WEBAUTHN_RP_ID || "localhost",
      origin: fallbackOrigin,
    };
  }
}

export class WebAuthnCountersignManager {
  private readonly store: AuditAndStateStore;
  private readonly pendingRegChallenges = new Map<
    string,
    { challenge: string; ownerAccount: string; deviceLabel: string; rp: RpContext; expiresAt: number }
  >();
  private readonly pendingChallenges = new Map<string, PendingIhitlChallenge>();
  private readonly consumedNonces = new Set<string>();
  private readonly issuedReceipts = new Map<string, { receipt: IhitlReceipt; consumedForSettlement: boolean }>();

  constructor(store: AuditAndStateStore) {
    this.store = store;
  }

  async createRegistrationOptions(params: {
    ownerAccount: string;
    deviceLabel: string;
    rp: RpContext;
  }) {
    const existingDevices = this.store.listDevices();
    const options = await generateRegistrationOptions({
      rpName: params.rp.rpName,
      rpID: params.rp.rpID,
      userName: `${params.ownerAccount.slice(0, 10)}@concordium`,
      userDisplayName: `Concordium Owner (${params.deviceLabel})`,
      attestationType: "none",
      excludeCredentials: existingDevices.map((d) => ({
        id: d.credentialId,
        transports: d.transports as AuthenticatorTransport[],
      })),
      authenticatorSelection: {
        // Platform authenticator targets iPhone Face ID / Touch ID / Android Biometrics Secure Enclave
        authenticatorAttachment: "platform",
        residentKey: "preferred",
        userVerification: "required",
      },
    });

    const regId = `reg_${randomUUID().slice(0, 10)}`;
    this.pendingRegChallenges.set(regId, {
      challenge: options.challenge,
      ownerAccount: params.ownerAccount,
      deviceLabel: params.deviceLabel,
      rp: params.rp,
      expiresAt: Date.now() + 180_000,
    });

    return { regId, options };
  }

  async verifyAndStoreRegistration(params: {
    regId: string;
    response: RegistrationResponseJSON;
  }): Promise<StoredWebAuthnDevice> {
    const pending = this.pendingRegChallenges.get(params.regId);
    if (!pending) {
      throw new Error("Registration challenge not found or expired");
    }
    this.pendingRegChallenges.delete(params.regId);
    if (Date.now() > pending.expiresAt) {
      throw new Error("Registration challenge expired");
    }

    const verification = await verifyRegistrationResponse({
      response: params.response,
      expectedChallenge: pending.challenge,
      expectedOrigin: pending.rp.origin,
      expectedRPID: pending.rp.rpID,
      requireUserPresence: true,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw new Error("WebAuthn hardware device registration verification failed");
    }

    const { credential, userVerified } = verification.registrationInfo;
    if (!userVerified) {
      throw new Error("Strong I-HITL requires biometric/PIN user verification (UV=1)");
    }

    const device: StoredWebAuthnDevice = {
      credentialId: credential.id,
      publicKeyBase64: Buffer.from(credential.publicKey).toString("base64"),
      counter: credential.counter,
      ownerAccount: pending.ownerAccount,
      deviceLabel: pending.deviceLabel,
      transports: credential.transports ?? ["internal"],
      createdAt: new Date().toISOString(),
    };
    this.store.saveDevice(device);
    return device;
  }

  /**
   * Registers a raw COSE public key directly (used by cryptographic unit tests & hardware fixtures).
   */
  registerTestDevice(device: StoredWebAuthnDevice): void {
    this.store.saveDevice(device);
  }

  createIhitlChallenge(
    intentInput: Omit<CanonicalIhitlIntent, "v" | "challengeNonce" | "expiresAt"> & {
      challengeNonce?: string;
      ttlSeconds?: number;
    }
  ): PendingIhitlChallenge {
    const challengeNonce = intentInput.challengeNonce ?? randomBytes(16).toString("hex");
    const ttlSeconds = Math.min(Math.max(intentInput.ttlSeconds ?? 300, 15), 300);
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;

    const intent: CanonicalIhitlIntent = {
      v: 1,
      network: intentInput.network,
      action: intentInput.action,
      agentDid: intentInput.agentDid,
      ownerAccount: intentInput.ownerAccount,
      senderAccount: intentInput.senderAccount,
      recipientAccount: intentInput.recipientAccount,
      tokenId: intentInput.tokenId,
      amountMinor: intentInput.amountMinor,
      resourceDescription: intentInput.resourceDescription,
      txPayloadHash: intentInput.txPayloadHash,
      challengeNonce,
      expiresAt,
    };

    const intentHashHex = computeIntentHashHex(intent);
    const intentHashBase64Url = computeIntentHashBase64Url(intent);
    const challengeId = `ihitl_${randomUUID().slice(0, 12)}`;

    // Supersede any stale PENDING challenge for the same action so the mobile approver stays uncluttered
    for (const existing of this.pendingChallenges.values()) {
      if (existing.status === "PENDING" && existing.intent.action === intentInput.action) {
        existing.status = "EXPIRED";
      }
    }

    const pending: PendingIhitlChallenge = {
      challengeId,
      intent,
      intentHashHex,
      intentHashBase64Url,
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    this.pendingChallenges.set(challengeId, pending);
    return pending;
  }

  getChallenge(challengeId: string): PendingIhitlChallenge | null {
    const ch = this.pendingChallenges.get(challengeId);
    if (!ch) return null;
    if (ch.status === "PENDING" && Math.floor(Date.now() / 1000) > ch.intent.expiresAt) {
      ch.status = "EXPIRED";
    }
    return ch;
  }

  listChallenges(): PendingIhitlChallenge[] {
    const now = Math.floor(Date.now() / 1000);
    const list: PendingIhitlChallenge[] = [];
    for (const ch of this.pendingChallenges.values()) {
      if (ch.status === "PENDING" && now > ch.intent.expiresAt) {
        ch.status = "EXPIRED";
      }
      list.push(ch);
    }
    return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  rejectChallenge(challengeId: string): PendingIhitlChallenge | null {
    const ch = this.getChallenge(challengeId);
    if (!ch) return null;
    if (ch.status === "PENDING") {
      ch.status = "REJECTED";
    }
    return ch;
  }

  async createAuthenticationOptionsForChallenge(challengeId: string, rp: RpContext) {
    const ch = this.getChallenge(challengeId);
    if (!ch) throw new Error("I-HITL challenge not found");
    if (ch.status !== "PENDING") throw new Error(`Challenge is not pending (status=${ch.status})`);

    const devices = this.store.listDevices();
    if (devices.length === 0) {
      throw new Error("No isolated mobile hardware device enrolled yet. Enroll your phone on /approve first.");
    }

    // Bind WebAuthn challenge DIRECTLY to the canonical SHA-256 intent digest!
    const options = await generateAuthenticationOptions({
      rpID: rp.rpID,
      challenge: Buffer.from(ch.intentHashHex, "hex"),
      userVerification: "required",
      allowCredentials: devices.map((d) => ({
        id: d.credentialId,
        transports: d.transports as AuthenticatorTransport[],
      })),
    });

    return { challenge: ch, options };
  }

  async verifyCountersignAssertion(params: {
    challengeId: string;
    response: AuthenticationResponseJSON;
    rp: RpContext;
  }): Promise<{ challenge: PendingIhitlChallenge; receipt: IhitlReceipt }> {
    const ch = this.getChallenge(params.challengeId);
    if (!ch) {
      throw new Error("I-HITL challenge not found");
    }
    if (ch.status === "EXPIRED" || Math.floor(Date.now() / 1000) > ch.intent.expiresAt) {
      ch.status = "EXPIRED";
      throw new Error("I-HITL challenge expired");
    }
    if (ch.status !== "PENDING") {
      throw new Error(`I-HITL challenge already ${ch.status.toLowerCase()} (replay rejected)`);
    }
    if (this.consumedNonces.has(ch.intent.challengeNonce)) {
      throw new Error("I-HITL challenge nonce already consumed (replay rejected)");
    }

    const device = this.store.getDevice(params.response.id);
    if (!device) {
      throw new Error(`Unknown hardware credential ${params.response.id}`);
    }

    const verification = await verifyAuthenticationResponse({
      response: params.response,
      expectedChallenge: ch.intentHashBase64Url,
      expectedOrigin: params.rp.origin,
      expectedRPID: params.rp.rpID,
      credential: {
        id: device.credentialId,
        publicKey: new Uint8Array(Buffer.from(device.publicKeyBase64, "base64")),
        counter: device.counter,
        transports: device.transports as AuthenticatorTransport[],
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      throw new Error("Cryptographic P-256 hardware signature verification failed");
    }

    if (!verification.authenticationInfo.userVerified) {
      throw new Error("Strong I-HITL violation: User Verification (UV=1 biometric) flag missing");
    }

    // Burn nonce atomically & update monotonic signCount
    this.consumedNonces.add(ch.intent.challengeNonce);
    this.store.updateDeviceCounter(device.credentialId, verification.authenticationInfo.newCounter);

    const receiptHashHex = computeReceiptHash(
      ch.intentHashHex,
      params.response.response.signature,
      params.response.response.authenticatorData
    );

    const receipt: IhitlReceipt = {
      challengeId: ch.challengeId,
      intentHashHex: ch.intentHashHex,
      receiptHashHex,
      txPayloadHash: ch.intent.txPayloadHash,
      credentialId: device.credentialId,
      userVerified: true,
      signCount: verification.authenticationInfo.newCounter,
      approvedAt: new Date().toISOString(),
      expiresAt: ch.intent.expiresAt,
      memo: encodeIhitlMemo(receiptHashHex),
    };

    ch.status = "APPROVED";
    ch.receipt = receipt;
    this.issuedReceipts.set(receiptHashHex, { receipt, consumedForSettlement: false });

    return { challenge: ch, receipt };
  }

  /**
   * Validates and atomically consumes a detached I-HITL receipt at settlement / cap-raise time.
   * Cryptographically defeats TOCTOU parameter tampering and receipt replay.
   */
  consumeReceiptForExecution(params: {
    receiptHashHex: string;
    expectedTxPayloadHash: string;
    expectedAction: "X402_VCHF_PAYMENT" | "CAP_RAISE";
    expectedAmountMinor: string;
  }): { valid: true; receipt: IhitlReceipt } | { valid: false; code: string; error: string } {
    const entry = this.issuedReceipts.get(params.receiptHashHex);
    if (!entry) {
      return {
        valid: false,
        code: "ERR_IHITL_RECEIPT_UNKNOWN",
        error: "Unknown or forged I-HITL countersign receipt.",
      };
    }
    if (entry.consumedForSettlement) {
      return {
        valid: false,
        code: "ERR_IHITL_RECEIPT_REPLAYED",
        error: "I-HITL countersign receipt was already consumed (single-use enforcement).",
      };
    }
    if (Math.floor(Date.now() / 1000) > entry.receipt.expiresAt) {
      return {
        valid: false,
        code: "ERR_IHITL_RECEIPT_EXPIRED",
        error: "I-HITL countersign receipt expired.",
      };
    }

    const challenge = this.pendingChallenges.get(entry.receipt.challengeId);
    if (!challenge) {
      return {
        valid: false,
        code: "ERR_IHITL_CHALLENGE_MISSING",
        error: "Originating I-HITL challenge record missing.",
      };
    }

    if (challenge.intent.action !== params.expectedAction) {
      return {
        valid: false,
        code: "ERR_IHITL_ACTION_MISMATCH",
        error: `Receipt authorized ${challenge.intent.action}, not ${params.expectedAction}.`,
      };
    }

    if (challenge.intent.amountMinor !== params.expectedAmountMinor) {
      return {
        valid: false,
        code: "ERR_IHITL_TOCTOU_AMOUNT_MISMATCH",
        error: `TOCTOU tamper detected: human approved ${challenge.intent.amountMinor} minor units, agent submitted ${params.expectedAmountMinor}.`,
      };
    }

    if (entry.receipt.txPayloadHash !== params.expectedTxPayloadHash) {
      return {
        valid: false,
        code: "ERR_IHITL_TOCTOU_PAYLOAD_MISMATCH",
        error: "TOCTOU tamper detected: Concordium transaction payload hash does not match the human-countersigned intent.",
      };
    }

    entry.consumedForSettlement = true;
    return { valid: true, receipt: entry.receipt };
  }
}
