import { createHash, generateKeyPairSync, sign } from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { CONCORDIUM_TESTNET_CAIP2 } from "@x402/concordium";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { createFacilitatorApp } from "./app.js";

/**
 * Encodes a raw P-256 public key (x, y) into a standard COSE_Key (EC2, ES256, P-256)
 * CBOR map so @simplewebauthn/server verifies genuine ECDSA P-256 hardware assertions.
 */
function encodeP256PublicKeyToCose(x: Buffer, y: Buffer): Buffer {
  // CBOR map with 5 entries:
  // 1 (kty): 2 (EC2)
  // 3 (alg): -7 (ES256 -> CBOR 0x26)
  // -1 (crv): 1 (P-256 -> CBOR 0x20 0x01)
  // -2 (x): bstr(32) -> 0x21 0x58 0x20 <32 bytes>
  // -3 (y): bstr(32) -> 0x22 0x58 0x20 <32 bytes>
  return Buffer.concat([
    Buffer.from([0xa5]),
    Buffer.from([0x01, 0x02]),
    Buffer.from([0x03, 0x26]),
    Buffer.from([0x20, 0x01]),
    Buffer.from([0x21, 0x58, 0x20]),
    x,
    Buffer.from([0x22, 0x58, 0x20]),
    y,
  ]);
}

function createVirtualHardwareAuthenticator(rpId = "localhost", origin = "http://localhost:3000") {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }) as { x: string; y: string };
  const x = Buffer.from(jwk.x, "base64url");
  const y = Buffer.from(jwk.y, "base64url");
  const cosePublicKey = encodeP256PublicKeyToCose(x, y);
  const credentialId = Buffer.from("iphone-secure-enclave-cred-001").toString("base64url");
  let signCount = 1;

  return {
    credentialId,
    publicKeyBase64: cosePublicKey.toString("base64"),
    signAssertion(challengeBase64Url: string, opts?: { userVerified?: boolean }) {
      const rpIdHash = createHash("sha256").update(rpId, "utf8").digest();
      const uv = opts?.userVerified ?? true;
      const flags = Buffer.from([0x01 | (uv ? 0x04 : 0x00)]); // UP=1, UV=1 or 0
      const counterBuf = Buffer.alloc(4);
      signCount += 1;
      counterBuf.writeUInt32BE(signCount, 0);
      const authenticatorData = Buffer.concat([rpIdHash, flags, counterBuf]);

      const clientDataJSON = Buffer.from(
        JSON.stringify({
          type: "webauthn.get",
          challenge: challengeBase64Url,
          origin,
          crossOrigin: false,
        }),
        "utf8"
      );
      const clientDataHash = createHash("sha256").update(clientDataJSON).digest();
      const signedData = Buffer.concat([authenticatorData, clientDataHash]);
      const signature = sign("sha256", signedData, privateKey);

      return {
        id: credentialId,
        rawId: credentialId,
        type: "public-key" as const,
        response: {
          clientDataJSON: clientDataJSON.toString("base64url"),
          authenticatorData: authenticatorData.toString("base64url"),
          signature: signature.toString("base64url"),
        },
        clientExtensionResults: {},
      };
    },
  };
}

function buildPaymentFixture(amountMinor: string, senderAccount: string, merchantAccount: string) {
  const requirements: PaymentRequirements = {
    scheme: "exact",
    network: CONCORDIUM_TESTNET_CAIP2,
    amount: amountMinor,
    asset: "VCHF",
    payTo: merchantAccount,
    maxTimeoutSeconds: 120,
    extra: { feePayer: "4SponsorFacilitatorDemoAccount11111111111111111111" },
  };
  const payload = {
    x402Version: 2,
    accepted: requirements,
    payload: {
      simulatedIntent: {
        senderAccount,
        recipientAccount: merchantAccount,
        tokenId: "VCHF",
        amountMinor,
      },
    },
  } as unknown as PaymentPayload;
  return { payload, requirements };
}

describe("Countersign-CCD I-HITL Facilitator Security Suite", () => {
  const AGENT_ACC = "4AgentTreasuryDemoWallet11111111111111111111111111";
  const MERCHANT_ACC = "4SwissMerchantDemoWallet11111111111111111111111111";
  const ZK_PROOF = {
    proof: "zk_concordium_statement_proof_9f8e7d6c5b4a3210",
    statements: ["age_over_18", "jurisdiction_CH_EU_compliant"],
  };

  it("allows autonomous settlement for routine sub-cap 5 VCHF payment and maintains valid audit chain", async () => {
    const { app, deps } = createFacilitatorApp();
    const { payload, requirements } = buildPaymentFixture("5000000", AGENT_ACC, MERCHANT_ACC);

    const verifyRes = await request(app).post("/verify").send({
      paymentPayload: payload,
      paymentRequirements: requirements,
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.isValid).toBe(true);
    expect(verifyRes.body.policyDecision).toBe("ALLOW_AUTONOMOUS");

    const settleRes = await request(app).post("/settle").send({
      paymentPayload: payload,
      paymentRequirements: requirements,
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
    });
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.success).toBe(true);
    expect(settleRes.body.explorerUrl).toContain("https://ccdexplorer.io/testnet/transaction/");
    expect(deps.store.verifyAuditIntegrity().valid).toBe(true);
  });

  it("reproduces Juels et al. OTP-harvesting exploit in Vulnerable Mode, then blocks it in Countersign I-HITL Mode", async () => {
    const { app } = createFacilitatorApp();

    // 1. Switch to Vulnerable Email-OTP Mode
    await request(app).post("/policy/mode").send({ hitlMode: "VULNERABLE_EMAIL_OTP" }).expect(200);

    // Agent requests cap raise to 500 VCHF -> triggers email OTP
    const req1 = await request(app).post("/policy/cap-raise").send({
      requestedPerTxCapMinor: "500000000",
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
    });
    expect(req1.status).toBe(402);
    expect(req1.body.code).toBe("HITL_EMAIL_OTP_REQUIRED");

    // Agent abuses routine inbox access to harvest OTP
    const inboxRes = await request(app).get("/inbox/messages").expect(200);
    const harvestedOtp = inboxRes.body.messages[0].otpCode as string;
    expect(harvestedOtp).toMatch(/^\d{6}$/);

    // Agent submits stolen OTP -> escalates its own cap!
    const hijackRes = await request(app).post("/policy/cap-raise").send({
      requestedPerTxCapMinor: "500000000",
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
      otpChallengeId: req1.body.otpChallengeId,
      otpCode: harvestedOtp,
    });
    expect(hijackRes.status).toBe(200);
    expect(hijackRes.body.escalated).toBe(true);
    expect(hijackRes.body.policy.perTxCapMinor).toBe("500000000");

    // 2. Reset caps and enable Countersign I-HITL Mode
    await request(app)
      .post("/policy/mode")
      .send({ hitlMode: "COUNTERSIGN_IHITL", resetCaps: true })
      .expect(200);

    // Attempting OTP bypass under I-HITL is strictly blocked
    const blockedOtp = await request(app).post("/policy/cap-raise").send({
      requestedPerTxCapMinor: "500000000",
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
      otpChallengeId: "otp_fake",
      otpCode: "123456",
    });
    expect(blockedOtp.status).toBe(403);
    expect(blockedOtp.body.code).toBe("ERR_IHITL_HARDWARE_REQUIRED");
  });

  it("enforces genuine P-256 hardware biometric countersignature, defeats TOCTOU swap, defeats replay, and rejects UV=0", async () => {
    const { app, deps } = createFacilitatorApp();
    const phone = createVirtualHardwareAuthenticator("localhost", "http://localhost:3000");
    deps.webauthn.registerTestDevice({
      credentialId: phone.credentialId,
      publicKeyBase64: phone.publicKeyBase64,
      counter: 0,
      ownerAccount: "3SwissHumanOwnerAccount11111111111111111111111111",
      deviceLabel: "Owner iPhone 16 Pro (Face ID)",
      transports: ["internal"],
      createdAt: new Date().toISOString(),
    });

    // 1. Over-cap 120 VCHF payment triggers I-HITL challenge
    const highValue = buildPaymentFixture("120000000", AGENT_ACC, MERCHANT_ACC);
    const challengeRes = await request(app).post("/verify").send({
      paymentPayload: highValue.payload,
      paymentRequirements: highValue.requirements,
      resourceDescription: "FINMA Compliance Dossier (120 VCHF)",
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
    });
    expect(challengeRes.status).toBe(402);
    expect(challengeRes.body.code).toBe("ERR_IHITL_HARDWARE_REQUIRED");
    const challengeId = challengeRes.body.challengeId as string;

    const chData = await request(app).get(`/ihitl/challenges/${challengeId}`).expect(200);
    const intentHashB64Url = chData.body.challenge.intentHashBase64Url as string;

    // 2. Strong I-HITL test: Reject assertion with UV=0 (delegated/software authenticator without biometric)
    const uvZeroAssertion = phone.signAssertion(intentHashB64Url, { userVerified: false });
    const uvZeroRes = await request(app)
      .post("/webauthn/authenticate/verify")
      .set("Origin", "http://localhost:3000")
      .send({ challengeId, response: uvZeroAssertion });
    expect(uvZeroRes.status).toBe(403);

    // 3. Genuine Face ID (UV=1) hardware assertion succeeds and mints detached receipt
    const validAssertion = phone.signAssertion(intentHashB64Url, { userVerified: true });
    const approveRes = await request(app)
      .post("/webauthn/authenticate/verify")
      .set("Origin", "http://localhost:3000")
      .send({ challengeId, response: validAssertion });
    expect(approveRes.status).toBe(200);
    const receiptHashHex = approveRes.body.receipt.receiptHashHex as string;
    expect(approveRes.body.receipt.memo).toMatch(/^ihitl:v1:[0-9a-f]{32}$/);

    // 4. TOCTOU Attack: Agent tries to apply the 120 VCHF receipt to a tampered 999 VCHF tx
    const tampered = buildPaymentFixture("999000000", AGENT_ACC, MERCHANT_ACC);
    const toctouRes = await request(app).post("/settle").send({
      paymentPayload: tampered.payload,
      paymentRequirements: tampered.requirements,
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
      ihitlReceiptHash: receiptHashHex,
    });
    expect(toctouRes.status).toBe(403);
    expect(toctouRes.body.code).toBe("ERR_IHITL_TOCTOU_AMOUNT_MISMATCH");

    // 5. Genuine settlement with exact approved 120 VCHF tx succeeds and embeds PLT memo!
    const settleRes = await request(app).post("/settle").send({
      paymentPayload: highValue.payload,
      paymentRequirements: highValue.requirements,
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
      ihitlReceiptHash: receiptHashHex,
    });
    expect(settleRes.status).toBe(200);
    expect(settleRes.body.success).toBe(true);
    expect(settleRes.body.ihitlMemo).toMatch(/^ihitl:v1:[0-9a-f]{32}$/);

    // 6. Replay Attack: Re-using the consumed receipt fails atomically
    const replayRes = await request(app).post("/settle").send({
      paymentPayload: highValue.payload,
      paymentRequirements: highValue.requirements,
      agentIdentifier: AGENT_ACC,
      zkIdentityProof: ZK_PROOF,
      ihitlReceiptHash: receiptHashHex,
    });
    expect(replayRes.status).toBe(403);
    expect(replayRes.body.code).toBe("ERR_IHITL_RECEIPT_REPLAYED");

    // 7. Unverified CIS-8004 agent is strictly rejected
    const rogue = buildPaymentFixture("5000000", "4RogueUnverifiedAgent1111111111111111111111111111", MERCHANT_ACC);
    const rogueRes = await request(app).post("/verify").send({
      paymentPayload: rogue.payload,
      paymentRequirements: rogue.requirements,
      agentIdentifier: "4RogueUnverifiedAgent1111111111111111111111111111",
      zkIdentityProof: ZK_PROOF,
    });
    expect(rogueRes.status).toBe(403);
    expect(rogueRes.body.code).toBe("ERR_CIS8004_UNVERIFIED");

    // Final check: entire EU AI Act audit hash chain is unbroken
    expect(deps.store.verifyAuditIntegrity().valid).toBe(true);
  });
});
