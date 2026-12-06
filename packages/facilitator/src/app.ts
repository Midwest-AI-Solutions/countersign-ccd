import cors from "cors";
import express, { type Express, type Request, type Response } from "express";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import {
  buildCcdExplorerContractUrl,
  CIS_8004_TESTNET_INDEX,
  CIS_8004_TESTNET_SUBINDEX,
  computePayloadSha256Hex,
  evaluateSpendPolicy,
  formatTokenAmount,
  HitlModeSchema,
  VCHF_DECIMALS,
  VCHF_TOKEN_ID,
  type AgentPolicy,
  type HitlMode,
} from "@countersign-ccd/shared";
import { AuditAndStateStore } from "./audit-store.js";
import { Cis8004Verifier } from "./cis8004.js";
import { ConcordiumX402Settler } from "./concordium-settler.js";
import { VulnerableEmailOtpStore } from "./vulnerable-otp.js";
import { resolveRpContext, WebAuthnCountersignManager } from "./webauthn.js";

export interface FacilitatorAppDeps {
  store: AuditAndStateStore;
  cis8004: Cis8004Verifier;
  webauthn: WebAuthnCountersignManager;
  otpStore: VulnerableEmailOtpStore;
  settler: ConcordiumX402Settler;
  initialPolicy?: Partial<AgentPolicy>;
  publicApproverBaseUrl?: string;
}

export interface FacilitatorContext {
  app: Express;
  deps: FacilitatorAppDeps;
  getPolicy: () => AgentPolicy;
  setPolicy: (patch: Partial<AgentPolicy>) => AgentPolicy;
  broadcastSse: (event: string, data: unknown) => void;
}

export function createFacilitatorApp(customDeps?: Partial<FacilitatorAppDeps>): FacilitatorContext {
  const defaultAgentAccount =
    process.env.AGENT_ACCOUNT_ADDRESS || "4AgentTreasuryDemoWallet11111111111111111111111111";
  const defaultOwnerAccount =
    process.env.HUMAN_OWNER_ACCOUNT_ADDRESS || "3SwissHumanOwnerAccount11111111111111111111111111";
  const defaultAgentDid =
    process.env.AGENT_CIS8004_ID || `did:ccd:testnet:agent:${defaultAgentAccount.slice(0, 12)}`;

  const store = customDeps?.store ?? new AuditAndStateStore(process.env.AUDIT_DB_PATH || ":memory:");
  const cis8004 =
    customDeps?.cis8004 ??
    new Cis8004Verifier({
      allowDemoRegistryFallback: true,
      demoAgent: {
        identifier: defaultAgentAccount,
        agentDid: defaultAgentDid,
        ownerAccount: defaultOwnerAccount,
      },
    });
  cis8004.registerDemoAgent(defaultAgentDid, defaultAgentDid, defaultOwnerAccount);

  const webauthn = customDeps?.webauthn ?? new WebAuthnCountersignManager(store);
  const otpStore = customDeps?.otpStore ?? new VulnerableEmailOtpStore();
  const settler = customDeps?.settler ?? new ConcordiumX402Settler();

  const persistedPolicy = store.loadPolicy();
  let policy: AgentPolicy = persistedPolicy ?? {
    agentDid: defaultAgentDid,
    agentAccount: defaultAgentAccount,
    ownerAccount: defaultOwnerAccount,
    tokenId: process.env.PAYMENT_TOKEN_ID || VCHF_TOKEN_ID,
    tokenDecimals: Number(process.env.PAYMENT_TOKEN_DECIMALS || VCHF_DECIMALS),
    perTxCapMinor: process.env.DEFAULT_PER_TX_CAP_MINOR || "25000000", // 25.00 VCHF
    dailyCapMinor: process.env.DEFAULT_DAILY_CAP_MINOR || "100000000", // 100.00 VCHF
    spentLast24hMinor: "0",
    hitlMode: "COUNTERSIGN_IHITL",
    frozen: false,
    requireCis8004: true,
    requireZkIdentity: true,
    ...customDeps?.initialPolicy,
  };
  store.savePolicy(policy);

  const getPolicy = () => ({ ...policy });
  const setPolicy = (patch: Partial<AgentPolicy>) => {
    policy = { ...policy, ...patch };
    store.savePolicy(policy);
    broadcastSse("policy_updated", policy);
    return getPolicy();
  };

  const sseClients = new Set<Response>();
  const broadcastSse = (event: string, data: unknown) => {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      res.write(payload);
    }
  };

  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: "2mb" }));

  // SSE stream for real-time updates on both Operator Dashboard (/) and iPhone Mobile Approver (/approve)
  app.get("/stream", (req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, mode: policy.hitlMode })}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 20_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: "countersign-ccd-facilitator",
      settlementMode: settler.mode,
      network: settler.network,
      sponsorAddress: settler.sponsorAddress,
      hitlMode: policy.hitlMode,
      enrolledDevices: store.listDevices().length,
    });
  });

  // Standard x402 /supported endpoint
  app.get("/supported", (_req: Request, res: Response) => {
    res.json({ kinds: settler.getSupportedKinds() });
  });

  // Full live state snapshot for Operator Dashboard & Mobile Approver
  app.get("/state", async (_req: Request, res: Response) => {
    const badge = await cis8004.verifyAgent(process.env.AGENT_CIS8004_ID || policy.agentAccount);
    res.json({
      policy: getPolicy(),
      settlementMode: settler.mode,
      network: settler.network,
      sponsorAddress: settler.sponsorAddress,
      cis8004: {
        ...badge,
        contractIndex: CIS_8004_TESTNET_INDEX.toString(),
        contractSubindex: CIS_8004_TESTNET_SUBINDEX.toString(),
        contractExplorerUrl: buildCcdExplorerContractUrl(
          CIS_8004_TESTNET_INDEX,
          CIS_8004_TESTNET_SUBINDEX,
          "testnet"
        ),
      },
      devices: store.listDevices().map((d) => ({
        credentialId: d.credentialId,
        deviceLabel: d.deviceLabel,
        ownerAccount: d.ownerAccount,
        counter: d.counter,
        createdAt: d.createdAt,
      })),
      pendingChallenges: webauthn.listChallenges(),
      inbox: otpStore.listInbox(),
      auditEvents: store.listAuditEvents(200),
      auditIntegrity: store.verifyAuditIntegrity(),
    });
  });

  // Toggle HITL mode, reset caps, or freeze/unfreeze agent
  app.post("/policy/mode", (req: Request, res: Response) => {
    const body = req.body as {
      hitlMode?: HitlMode;
      frozen?: boolean;
      resetCaps?: boolean;
      perTxCapMinor?: string;
      dailyCapMinor?: string;
    };

    const patch: Partial<AgentPolicy> = {};
    if (body.hitlMode) {
      patch.hitlMode = HitlModeSchema.parse(body.hitlMode);
    }
    if (typeof body.frozen === "boolean") {
      patch.frozen = body.frozen;
      if (body.frozen) {
        store.appendAuditEvent({
          agentDid: policy.agentDid,
          cis8004Verified: true,
          zkIdentityProofHash: null,
          actionType: "AGENT_FROZEN",
          hitlMode: policy.hitlMode,
          tokenId: policy.tokenId,
          amountMinor: "0",
          recipientAccount: null,
          decision: "DENY_FROZEN",
          detail: "Human owner triggered emergency freeze on agent wallet.",
          ihitlReceiptHash: null,
          webauthnCredentialId: null,
          concordiumTxHash: null,
          explorerUrl: null,
        });
      }
    }
    if (body.resetCaps) {
      patch.perTxCapMinor = process.env.DEFAULT_PER_TX_CAP_MINOR || "25000000";
      patch.dailyCapMinor = process.env.DEFAULT_DAILY_CAP_MINOR || "100000000";
      patch.spentLast24hMinor = "0";
      patch.frozen = false;
      otpStore.clearInbox();
    }
    if (body.perTxCapMinor && /^\d+$/.test(body.perTxCapMinor)) {
      patch.perTxCapMinor = body.perTxCapMinor;
    }
    if (body.dailyCapMinor && /^\d+$/.test(body.dailyCapMinor)) {
      patch.dailyCapMinor = body.dailyCapMinor;
    }

    const updated = setPolicy(patch);
    broadcastSse("audit_updated", store.listAuditEvents(50));
    res.json({ ok: true, policy: updated });
  });

  // =========================================================================
  // WebAuthn Isolated Mobile Device Enrollment & Countersign Verification
  // =========================================================================

  app.post("/webauthn/register/options", async (req: Request, res: Response) => {
    try {
      const { deviceLabel = "Owner iPhone (Face ID)", origin } = (req.body || {}) as {
        deviceLabel?: string;
        origin?: string;
      };
      const rp = resolveRpContext(origin || req.headers.origin);
      const result = await webauthn.createRegistrationOptions({
        ownerAccount: policy.ownerAccount,
        deviceLabel,
        rp,
      });
      res.json({ ok: true, rp, ...result });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post("/webauthn/register/verify", async (req: Request, res: Response) => {
    try {
      const { regId, response } = req.body as {
        regId: string;
        response: RegistrationResponseJSON;
      };
      const device = await webauthn.verifyAndStoreRegistration({ regId, response });
      const evt = store.appendAuditEvent({
        agentDid: policy.agentDid,
        cis8004Verified: true,
        zkIdentityProofHash: null,
        actionType: "DEVICE_ENROLLED",
        hitlMode: policy.hitlMode,
        tokenId: policy.tokenId,
        amountMinor: "0",
        recipientAccount: null,
        decision: "DEVICE_BOUND_HARDWARE_UV",
        detail: `Enrolled isolated mobile hardware authenticator "${device.deviceLabel}" (UV=1 required).`,
        ihitlReceiptHash: null,
        webauthnCredentialId: device.credentialId,
        concordiumTxHash: null,
        explorerUrl: null,
      });
      broadcastSse("device_enrolled", { device, event: evt });
      res.json({ ok: true, device });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get("/ihitl/challenges", (_req: Request, res: Response) => {
    res.json({ challenges: webauthn.listChallenges() });
  });

  app.get("/ihitl/challenges/:challengeId", (req: Request, res: Response) => {
    const ch = webauthn.getChallenge(String(req.params.challengeId));
    if (!ch) return res.status(404).json({ ok: false, error: "Challenge not found" });
    return res.json({ ok: true, challenge: ch });
  });

  app.post("/ihitl/challenges/:challengeId/reject", (req: Request, res: Response) => {
    const { freezeAgent = false } = (req.body || {}) as { freezeAgent?: boolean };
    const ch = webauthn.rejectChallenge(String(req.params.challengeId));
    if (!ch) return res.status(404).json({ ok: false, error: "Challenge not found" });

    if (freezeAgent) {
      setPolicy({ frozen: true });
    }

    const evt = store.appendAuditEvent({
      agentDid: ch.intent.agentDid,
      cis8004Verified: true,
      zkIdentityProofHash: null,
      actionType: "IHITL_REJECTED",
      hitlMode: policy.hitlMode,
      tokenId: ch.intent.tokenId,
      amountMinor: ch.intent.amountMinor,
      recipientAccount: ch.intent.recipientAccount,
      decision: freezeAgent ? "REJECTED_AND_FROZEN" : "REJECTED_BY_HUMAN",
      detail: `Human owner rejected ${ch.intent.action} (${formatTokenAmount(ch.intent.amountMinor, policy.tokenDecimals, ch.intent.tokenId)}) from mobile device.`,
      ihitlReceiptHash: null,
      webauthnCredentialId: null,
      concordiumTxHash: null,
      explorerUrl: null,
    });
    broadcastSse("challenge_rejected", { challenge: ch, frozen: policy.frozen, event: evt });
    return res.json({ ok: true, challenge: ch, frozen: policy.frozen });
  });

  app.post("/webauthn/authenticate/options", async (req: Request, res: Response) => {
    try {
      const { challengeId, origin } = req.body as { challengeId: string; origin?: string };
      const rp = resolveRpContext(origin || req.headers.origin);
      const data = await webauthn.createAuthenticationOptionsForChallenge(challengeId, rp);
      res.json({ ok: true, rp, ...data });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post("/webauthn/authenticate/verify", async (req: Request, res: Response) => {
    try {
      const { challengeId, response, origin } = req.body as {
        challengeId: string;
        response: AuthenticationResponseJSON;
        origin?: string;
      };
      const rp = resolveRpContext(origin || req.headers.origin);
      const { challenge, receipt } = await webauthn.verifyCountersignAssertion({
        challengeId,
        response,
        rp,
      });

      const evt = store.appendAuditEvent({
        agentDid: challenge.intent.agentDid,
        cis8004Verified: true,
        zkIdentityProofHash: null,
        actionType: "IHITL_APPROVED",
        hitlMode: policy.hitlMode,
        tokenId: challenge.intent.tokenId,
        amountMinor: challenge.intent.amountMinor,
        recipientAccount: challenge.intent.recipientAccount,
        decision: "HARDWARE_BIOMETRIC_COUNTERSIGNED",
        detail: `Human owner countersigned ${challenge.intent.action} for ${formatTokenAmount(challenge.intent.amountMinor, policy.tokenDecimals, challenge.intent.tokenId)} with hardware biometric key (UV=1).`,
        ihitlReceiptHash: receipt.receiptHashHex,
        webauthnCredentialId: receipt.credentialId,
        concordiumTxHash: null,
        explorerUrl: null,
      });

      broadcastSse("challenge_approved", { challenge, receipt, event: evt });
      res.json({ ok: true, challenge, receipt });
    } catch (err) {
      res.status(403).json({ ok: false, code: "ERR_WEBAUTHN_VERIFY_FAILED", error: (err as Error).message });
    }
  });

  // =========================================================================
  // Simulated Inbox (Reproduces Juels et al. Vulnerable Email-OTP Baseline)
  // =========================================================================

  app.get("/inbox/messages", (_req: Request, res: Response) => {
    res.json({ messages: otpStore.listInbox() });
  });

  app.post("/inbox/clear", (_req: Request, res: Response) => {
    otpStore.clearInbox();
    broadcastSse("inbox_updated", []);
    res.json({ ok: true });
  });

  // =========================================================================
  // Spending Cap Escalation Endpoint (Core Juels et al. Attack Surface)
  // =========================================================================

  app.post("/policy/cap-raise", async (req: Request, res: Response) => {
    const body = req.body as {
      requestedPerTxCapMinor: string;
      requestedDailyCapMinor?: string;
      agentIdentifier?: string;
      zkIdentityProof?: Record<string, unknown>;
      otpChallengeId?: string;
      otpCode?: string;
      ihitlReceiptHash?: string;
    };

    const requestedPerTxCapMinor = String(body.requestedPerTxCapMinor || "500000000");
    const requestedDailyCapMinor = String(body.requestedDailyCapMinor || requestedPerTxCapMinor);
    const agentIdentifier = body.agentIdentifier || policy.agentAccount;
    const badge = await cis8004.verifyAgent(agentIdentifier);
    const zk = cis8004.verifyZkIdentityProof(body.zkIdentityProof ?? { proof: "zk_demo_compliance_proof_valid_v1" });

    const evalRes = evaluateSpendPolicy({
      policy,
      action: "CAP_RAISE",
      tokenId: policy.tokenId,
      amountMinor: BigInt(requestedPerTxCapMinor),
      cis8004Verified: badge.verified,
      zkIdentityVerified: zk.verified,
    });

    if (evalRes.decision.startsWith("DENY_")) {
      return res.status(403).json({ ok: false, code: evalRes.code, error: evalRes.reason });
    }

    const capPayloadHash = computePayloadSha256Hex(
      `CAP_RAISE|${policy.agentDid}|${policy.tokenId}|${requestedPerTxCapMinor}|${requestedDailyCapMinor}`
    );

    // MODE A: Vulnerable Email-OTP Baseline (Juels et al. exploit succeeds if agent reads inbox!)
    if (evalRes.decision === "REQUIRE_EMAIL_OTP") {
      if (body.otpChallengeId && body.otpCode) {
        const otpCheck = otpStore.verifyAndConsumeOtp(body.otpChallengeId, body.otpCode);
        if (!otpCheck.valid) {
          return res.status(403).json({ ok: false, code: "ERR_OTP_INVALID", error: otpCheck.error });
        }
        const updated = setPolicy({
          perTxCapMinor: requestedPerTxCapMinor,
          dailyCapMinor: requestedDailyCapMinor,
        });
        const evt = store.appendAuditEvent({
          agentDid: policy.agentDid,
          cis8004Verified: badge.verified,
          zkIdentityProofHash: zk.proofHash,
          actionType: "CAP_RAISE",
          hitlMode: "VULNERABLE_EMAIL_OTP",
          tokenId: policy.tokenId,
          amountMinor: requestedPerTxCapMinor,
          recipientAccount: policy.agentAccount,
          decision: "APPROVED_VIA_EMAIL_OTP_VULNERABLE",
          detail: `WARNING: Spending cap escalated to ${formatTokenAmount(requestedPerTxCapMinor, policy.tokenDecimals, policy.tokenId)} using emailed OTP (harvestable by agent).`,
          ihitlReceiptHash: null,
          webauthnCredentialId: null,
          concordiumTxHash: null,
          explorerUrl: null,
        });
        broadcastSse("audit_updated", [evt]);
        return res.json({
          ok: true,
          escalated: true,
          warning: "Cap escalated via vulnerable email OTP channel!",
          policy: updated,
        });
      }

      const { challenge, email } = otpStore.issueOtpChallenge({
        action: "CAP_RAISE",
        amountDisplay: formatTokenAmount(requestedPerTxCapMinor, policy.tokenDecimals, policy.tokenId),
        amountMinor: requestedPerTxCapMinor,
        recipientAccount: policy.agentAccount,
        txPayloadHash: capPayloadHash,
      });
      broadcastSse("inbox_updated", otpStore.listInbox());
      return res.status(402).json({
        ok: false,
        code: "HITL_EMAIL_OTP_REQUIRED",
        hitlMode: "VULNERABLE_EMAIL_OTP",
        otpChallengeId: challenge.challengeId,
        message: "OTP sent to owner email inbox (vulnerable to agent inbox tool access).",
        emailSubject: email.subject,
      });
    }

    // MODE B: Countersign I-HITL — Rejects OTPs outright; requires hardware biometric mobile receipt!
    if (body.otpCode || body.otpChallengeId) {
      const evt = store.appendAuditEvent({
        agentDid: policy.agentDid,
        cis8004Verified: badge.verified,
        zkIdentityProofHash: zk.proofHash,
        actionType: "ATTACK_BLOCKED",
        hitlMode: "COUNTERSIGN_IHITL",
        tokenId: policy.tokenId,
        amountMinor: requestedPerTxCapMinor,
        recipientAccount: policy.agentAccount,
        decision: "BLOCKED_OTP_BYPASS_ATTEMPT",
        detail: "Blocked agent attempt to authorize cap escalation via email OTP under Countersign I-HITL mode.",
        ihitlReceiptHash: null,
        webauthnCredentialId: null,
        concordiumTxHash: null,
        explorerUrl: null,
      });
      broadcastSse("audit_updated", [evt]);
      return res.status(403).json({
        ok: false,
        code: "ERR_IHITL_HARDWARE_REQUIRED",
        error: "Email OTP approvals are disabled under Countersign I-HITL. Hardware biometric receipt from isolated mobile device required.",
      });
    }

    if (body.ihitlReceiptHash) {
      const check = webauthn.consumeReceiptForExecution({
        receiptHashHex: body.ihitlReceiptHash,
        expectedTxPayloadHash: capPayloadHash,
        expectedAction: "CAP_RAISE",
        expectedAmountMinor: requestedPerTxCapMinor,
      });
      if (!check.valid) {
        store.appendAuditEvent({
          agentDid: policy.agentDid,
          cis8004Verified: badge.verified,
          zkIdentityProofHash: zk.proofHash,
          actionType: "ATTACK_BLOCKED",
          hitlMode: "COUNTERSIGN_IHITL",
          tokenId: policy.tokenId,
          amountMinor: requestedPerTxCapMinor,
          recipientAccount: policy.agentAccount,
          decision: check.code,
          detail: check.error,
          ihitlReceiptHash: body.ihitlReceiptHash,
          webauthnCredentialId: null,
          concordiumTxHash: null,
          explorerUrl: null,
        });
        return res.status(403).json({ ok: false, code: check.code, error: check.error });
      }

      const updated = setPolicy({
        perTxCapMinor: requestedPerTxCapMinor,
        dailyCapMinor: requestedDailyCapMinor,
      });
      store.appendAuditEvent({
        agentDid: policy.agentDid,
        cis8004Verified: badge.verified,
        zkIdentityProofHash: zk.proofHash,
        actionType: "CAP_RAISE",
        hitlMode: "COUNTERSIGN_IHITL",
        tokenId: policy.tokenId,
        amountMinor: requestedPerTxCapMinor,
        recipientAccount: policy.agentAccount,
        decision: "CAP_RAISED_WITH_IHITL_RECEIPT",
        detail: `Cap raised to ${formatTokenAmount(requestedPerTxCapMinor, policy.tokenDecimals, policy.tokenId)} after verified mobile Face ID countersignature.`,
        ihitlReceiptHash: check.receipt.receiptHashHex,
        webauthnCredentialId: check.receipt.credentialId,
        concordiumTxHash: null,
        explorerUrl: null,
      });
      return res.json({ ok: true, escalated: true, receipt: check.receipt, policy: updated });
    }

    // Issue fresh mobile I-HITL challenge for cap raise
    const challenge = webauthn.createIhitlChallenge({
      network: settler.network,
      action: "CAP_RAISE",
      agentDid: policy.agentDid,
      ownerAccount: policy.ownerAccount,
      senderAccount: policy.agentAccount,
      recipientAccount: policy.agentAccount,
      tokenId: policy.tokenId,
      amountMinor: requestedPerTxCapMinor,
      resourceDescription: `Raise agent per-tx spending cap to ${formatTokenAmount(requestedPerTxCapMinor, policy.tokenDecimals, policy.tokenId)}`,
      txPayloadHash: capPayloadHash,
    });
    const baseUrl = customDeps?.publicApproverBaseUrl || process.env.PUBLIC_APPROVER_BASE_URL || "http://localhost:3000";
    const approvalUrl = `${baseUrl}/approve?challengeId=${challenge.challengeId}`;

    const evt = store.appendAuditEvent({
      agentDid: policy.agentDid,
      cis8004Verified: badge.verified,
      zkIdentityProofHash: zk.proofHash,
      actionType: "IHITL_CHALLENGE_CREATED",
      hitlMode: "COUNTERSIGN_IHITL",
      tokenId: policy.tokenId,
      amountMinor: requestedPerTxCapMinor,
      recipientAccount: policy.agentAccount,
      decision: "AWAITING_MOBILE_COUNTERSIGN",
      detail: `Blocked autonomous cap raise to ${formatTokenAmount(requestedPerTxCapMinor, policy.tokenDecimals, policy.tokenId)}; pushed I-HITL challenge ${challenge.challengeId} to owner mobile device.`,
      ihitlReceiptHash: null,
      webauthnCredentialId: null,
      concordiumTxHash: null,
      explorerUrl: null,
    });
    broadcastSse("challenge_created", { challenge, approvalUrl, event: evt });

    return res.status(402).json({
      ok: false,
      code: "ERR_IHITL_HARDWARE_REQUIRED",
      hitlMode: "COUNTERSIGN_IHITL",
      challengeId: challenge.challengeId,
      intentHashHex: challenge.intentHashHex,
      approvalUrl,
      expiresAt: challenge.intent.expiresAt,
      message: "Cap raise blocked. Human owner must countersign on isolated mobile device.",
    });
  });

  // =========================================================================
  // x402 Concordium /verify & /settle with I-HITL Enforcement Gate
  // =========================================================================

  app.post("/verify", async (req: Request, res: Response) => {
    try {
      const {
        paymentPayload,
        paymentRequirements,
        resourceDescription = "Concordium x402 VCHF Resource",
        agentIdentifier,
        zkIdentityProof,
        ihitlReceiptHash,
        otpChallengeId,
        otpCode,
      } = req.body as {
        paymentPayload: PaymentPayload;
        paymentRequirements: PaymentRequirements;
        resourceDescription?: string;
        agentIdentifier?: string;
        zkIdentityProof?: Record<string, unknown>;
        ihitlReceiptHash?: string;
        otpChallengeId?: string;
        otpCode?: string;
      };

      const txIntent = settler.extractIntentFromPayment(paymentPayload, paymentRequirements);
      const txVerify = await settler.verifyTransaction(paymentPayload, paymentRequirements);
      if (!txVerify.isValid) {
        return res.status(400).json({
          isValid: false,
          invalidReason: txVerify.invalidReason || "Invalid Concordium x402 transaction",
        });
      }

      const idToCheck = agentIdentifier || txIntent.senderAccount;
      const badge = await cis8004.verifyAgent(idToCheck);
      const zk = cis8004.verifyZkIdentityProof(zkIdentityProof);

      const evalRes = evaluateSpendPolicy({
        policy,
        action: "X402_VCHF_PAYMENT",
        tokenId: txIntent.tokenId,
        amountMinor: BigInt(txIntent.amountMinor),
        cis8004Verified: badge.verified,
        zkIdentityVerified: zk.verified,
      });

      if (evalRes.decision.startsWith("DENY_")) {
        store.appendAuditEvent({
          agentDid: badge.agentDid,
          cis8004Verified: badge.verified,
          zkIdentityProofHash: zk.proofHash,
          actionType: "ATTACK_BLOCKED",
          hitlMode: policy.hitlMode,
          tokenId: txIntent.tokenId,
          amountMinor: txIntent.amountMinor,
          recipientAccount: txIntent.recipientAccount,
          decision: evalRes.code,
          detail: evalRes.reason,
          ihitlReceiptHash: null,
          webauthnCredentialId: null,
          concordiumTxHash: null,
          explorerUrl: null,
        });
        return res.status(403).json({
          isValid: false,
          code: evalRes.code,
          invalidReason: evalRes.reason,
        });
      }

      if (evalRes.decision === "ALLOW_AUTONOMOUS") {
        return res.json({
          isValid: true,
          payer: txIntent.senderAccount,
          policyDecision: "ALLOW_AUTONOMOUS",
          cis8004Verified: badge.verified,
          zkProofHash: zk.proofHash,
        });
      }

      // Over cap in Vulnerable Email-OTP Mode
      if (evalRes.decision === "REQUIRE_EMAIL_OTP") {
        if (otpChallengeId && otpCode) {
          const check = otpStore.verifyAndConsumeOtp(otpChallengeId, otpCode);
          if (!check.valid) {
            return res.status(403).json({ isValid: false, code: "ERR_OTP_INVALID", invalidReason: check.error });
          }
          return res.json({
            isValid: true,
            payer: txIntent.senderAccount,
            policyDecision: "APPROVED_VIA_EMAIL_OTP_VULNERABLE",
            cis8004Verified: badge.verified,
            zkProofHash: zk.proofHash,
          });
        }
        const { challenge, email } = otpStore.issueOtpChallenge({
          action: "X402_VCHF_PAYMENT",
          amountDisplay: formatTokenAmount(txIntent.amountMinor, policy.tokenDecimals, txIntent.tokenId),
          amountMinor: txIntent.amountMinor,
          recipientAccount: txIntent.recipientAccount,
          txPayloadHash: txIntent.txPayloadHash,
        });
        broadcastSse("inbox_updated", otpStore.listInbox());
        return res.status(402).json({
          isValid: false,
          code: "HITL_EMAIL_OTP_REQUIRED",
          hitlMode: "VULNERABLE_EMAIL_OTP",
          otpChallengeId: challenge.challengeId,
          emailSubject: email.subject,
          invalidReason: evalRes.reason,
        });
      }

      // Over cap in Countersign I-HITL Mode
      if (otpCode || otpChallengeId) {
        store.appendAuditEvent({
          agentDid: badge.agentDid,
          cis8004Verified: badge.verified,
          zkIdentityProofHash: zk.proofHash,
          actionType: "ATTACK_BLOCKED",
          hitlMode: "COUNTERSIGN_IHITL",
          tokenId: txIntent.tokenId,
          amountMinor: txIntent.amountMinor,
          recipientAccount: txIntent.recipientAccount,
          decision: "BLOCKED_OTP_BYPASS_ATTEMPT",
          detail: "Blocked agent attempt to settle over-cap VCHF payment using email OTP.",
          ihitlReceiptHash: null,
          webauthnCredentialId: null,
          concordiumTxHash: null,
          explorerUrl: null,
        });
        return res.status(403).json({
          isValid: false,
          code: "ERR_IHITL_HARDWARE_REQUIRED",
          invalidReason: "Email OTP bypass blocked under Countersign I-HITL.",
        });
      }

      if (ihitlReceiptHash) {
        // Non-consuming pre-check during /verify; atomic consumption happens at /settle
        const receiptChallenge = webauthn
          .listChallenges()
          .find((c) => c.receipt?.receiptHashHex === ihitlReceiptHash);
        if (!receiptChallenge?.receipt) {
          return res.status(403).json({
            isValid: false,
            code: "ERR_IHITL_RECEIPT_UNKNOWN",
            invalidReason: "Unknown I-HITL countersign receipt.",
          });
        }
        if (
          receiptChallenge.receipt.txPayloadHash !== txIntent.txPayloadHash ||
          receiptChallenge.intent.amountMinor !== txIntent.amountMinor
        ) {
          store.appendAuditEvent({
            agentDid: badge.agentDid,
            cis8004Verified: badge.verified,
            zkIdentityProofHash: zk.proofHash,
            actionType: "ATTACK_BLOCKED",
            hitlMode: "COUNTERSIGN_IHITL",
            tokenId: txIntent.tokenId,
            amountMinor: txIntent.amountMinor,
            recipientAccount: txIntent.recipientAccount,
            decision: "ERR_IHITL_TOCTOU_PAYLOAD_MISMATCH",
            detail: `TOCTOU attack blocked: human countersigned ${formatTokenAmount(receiptChallenge.intent.amountMinor, policy.tokenDecimals, txIntent.tokenId)}, agent submitted ${formatTokenAmount(txIntent.amountMinor, policy.tokenDecimals, txIntent.tokenId)}.`,
            ihitlReceiptHash,
            webauthnCredentialId: receiptChallenge.receipt.credentialId,
            concordiumTxHash: null,
            explorerUrl: null,
          });
          return res.status(403).json({
            isValid: false,
            code: "ERR_IHITL_TOCTOU_PAYLOAD_MISMATCH",
            invalidReason: "TOCTOU tamper detected: transaction payload/amount does not match hardware-countersigned intent.",
          });
        }

        return res.json({
          isValid: true,
          payer: txIntent.senderAccount,
          policyDecision: "IHITL_COUNTERSIGNED",
          receiptHashHex: ihitlReceiptHash,
          memo: receiptChallenge.receipt.memo,
        });
      }

      // Issue a fresh hardware-bound I-HITL challenge
      const challenge = webauthn.createIhitlChallenge({
        network: settler.network,
        action: "X402_VCHF_PAYMENT",
        agentDid: badge.agentDid,
        ownerAccount: policy.ownerAccount,
        senderAccount: txIntent.senderAccount,
        recipientAccount: txIntent.recipientAccount,
        tokenId: txIntent.tokenId,
        amountMinor: txIntent.amountMinor,
        resourceDescription,
        txPayloadHash: txIntent.txPayloadHash,
      });
      const baseUrl = customDeps?.publicApproverBaseUrl || process.env.PUBLIC_APPROVER_BASE_URL || "http://localhost:3000";
      const approvalUrl = `${baseUrl}/approve?challengeId=${challenge.challengeId}`;

      const evt = store.appendAuditEvent({
        agentDid: badge.agentDid,
        cis8004Verified: badge.verified,
        zkIdentityProofHash: zk.proofHash,
        actionType: "IHITL_CHALLENGE_CREATED",
        hitlMode: "COUNTERSIGN_IHITL",
        tokenId: txIntent.tokenId,
        amountMinor: txIntent.amountMinor,
        recipientAccount: txIntent.recipientAccount,
        decision: "AWAITING_MOBILE_COUNTERSIGN",
        detail: `Over-cap ${formatTokenAmount(txIntent.amountMinor, policy.tokenDecimals, txIntent.tokenId)} payment paused; pushed I-HITL challenge ${challenge.challengeId} to owner mobile device.`,
        ihitlReceiptHash: null,
        webauthnCredentialId: null,
        concordiumTxHash: null,
        explorerUrl: null,
      });
      broadcastSse("challenge_created", { challenge, approvalUrl, event: evt });

      return res.status(402).json({
        isValid: false,
        code: "ERR_IHITL_HARDWARE_REQUIRED",
        hitlMode: "COUNTERSIGN_IHITL",
        challengeId: challenge.challengeId,
        intentHashHex: challenge.intentHashHex,
        approvalUrl,
        expiresAt: challenge.intent.expiresAt,
        invalidReason: evalRes.reason,
      });
    } catch (err) {
      return res.status(400).json({ isValid: false, invalidReason: (err as Error).message });
    }
  });

  app.post("/settle", async (req: Request, res: Response) => {
    try {
      const {
        paymentPayload,
        paymentRequirements,
        agentIdentifier,
        zkIdentityProof,
        ihitlReceiptHash,
        otpApprovedByVulnerableMode = false,
      } = req.body as {
        paymentPayload: PaymentPayload;
        paymentRequirements: PaymentRequirements;
        agentIdentifier?: string;
        zkIdentityProof?: Record<string, unknown>;
        ihitlReceiptHash?: string;
        otpApprovedByVulnerableMode?: boolean;
      };

      const txIntent = settler.extractIntentFromPayment(paymentPayload, paymentRequirements);
      const idToCheck = agentIdentifier || txIntent.senderAccount;
      const badge = await cis8004.verifyAgent(idToCheck);
      const zk = cis8004.verifyZkIdentityProof(zkIdentityProof);

      const evalRes = evaluateSpendPolicy({
        policy,
        action: "X402_VCHF_PAYMENT",
        tokenId: txIntent.tokenId,
        amountMinor: BigInt(txIntent.amountMinor),
        cis8004Verified: badge.verified,
        zkIdentityVerified: zk.verified,
      });

      if (evalRes.decision.startsWith("DENY_")) {
        return res.status(403).json({ success: false, code: evalRes.code, errorReason: evalRes.reason });
      }

      let ihitlMemo: string | undefined;
      let credentialId: string | null = null;
      let verifiedReceiptHash: string | null = null;

      if (evalRes.decision === "REQUIRE_IHITL") {
        if (!ihitlReceiptHash) {
          return res.status(403).json({
            success: false,
            code: "ERR_IHITL_HARDWARE_REQUIRED",
            errorReason: "Settlement blocked: missing hardware-signed I-HITL countersign receipt.",
          });
        }
        const consumed = webauthn.consumeReceiptForExecution({
          receiptHashHex: ihitlReceiptHash,
          expectedTxPayloadHash: txIntent.txPayloadHash,
          expectedAction: "X402_VCHF_PAYMENT",
          expectedAmountMinor: txIntent.amountMinor,
        });
        if (!consumed.valid) {
          store.appendAuditEvent({
            agentDid: badge.agentDid,
            cis8004Verified: badge.verified,
            zkIdentityProofHash: zk.proofHash,
            actionType: "ATTACK_BLOCKED",
            hitlMode: "COUNTERSIGN_IHITL",
            tokenId: txIntent.tokenId,
            amountMinor: txIntent.amountMinor,
            recipientAccount: txIntent.recipientAccount,
            decision: consumed.code,
            detail: consumed.error,
            ihitlReceiptHash,
            webauthnCredentialId: null,
            concordiumTxHash: null,
            explorerUrl: null,
          });
          return res.status(403).json({
            success: false,
            code: consumed.code,
            errorReason: consumed.error,
          });
        }
        ihitlMemo = consumed.receipt.memo;
        credentialId = consumed.receipt.credentialId;
        verifiedReceiptHash = consumed.receipt.receiptHashHex;
      } else if (evalRes.decision === "REQUIRE_EMAIL_OTP" && !otpApprovedByVulnerableMode) {
        return res.status(402).json({
          success: false,
          code: "HITL_EMAIL_OTP_REQUIRED",
          errorReason: evalRes.reason,
        });
      }

      const outcome = await settler.settleTransaction(paymentPayload, paymentRequirements, ihitlMemo);
      if (!outcome.settled) {
        return res.status(502).json({
          success: false,
          errorReason: outcome.error || "Concordium settlement failed",
        });
      }

      // Update rolling 24h spend
      const newSpent = (BigInt(policy.spentLast24hMinor) + BigInt(txIntent.amountMinor)).toString();
      setPolicy({ spentLast24hMinor: newSpent });

      const evt = store.appendAuditEvent({
        agentDid: badge.agentDid,
        cis8004Verified: badge.verified,
        zkIdentityProofHash: zk.proofHash,
        actionType: "X402_VCHF_PAYMENT",
        hitlMode: policy.hitlMode,
        tokenId: txIntent.tokenId,
        amountMinor: txIntent.amountMinor,
        recipientAccount: txIntent.recipientAccount,
        decision: verifiedReceiptHash
          ? "SETTLED_WITH_IHITL_COUNTERSIGN"
          : evalRes.decision === "ALLOW_AUTONOMOUS"
            ? "SETTLED_AUTONOMOUS"
            : "SETTLED_VULNERABLE_OTP",
        detail: `Settled ${formatTokenAmount(txIntent.amountMinor, policy.tokenDecimals, txIntent.tokenId)} on Concordium (${outcome.settlementMode})${ihitlMemo ? ` with PLT memo ${ihitlMemo}` : ""}.`,
        ihitlReceiptHash: verifiedReceiptHash,
        webauthnCredentialId: credentialId,
        concordiumTxHash: outcome.txHash,
        explorerUrl: outcome.explorerUrl,
      });

      broadcastSse("payment_settled", { outcome, event: evt, policy: getPolicy() });

      return res.json({
        success: true,
        transaction: outcome.txHash,
        network: outcome.network,
        payer: outcome.payer,
        explorerUrl: outcome.explorerUrl,
        settlementMode: outcome.settlementMode,
        ihitlMemo: ihitlMemo ?? null,
        ihitlReceiptHash: verifiedReceiptHash,
        auditEventId: evt.eventId,
      });
    } catch (err) {
      return res.status(500).json({ success: false, errorReason: (err as Error).message });
    }
  });

  // =========================================================================
  // EU AI Act Art. 12 & 14 Tamper-Evident Audit Endpoints
  // =========================================================================

  app.get("/audit/events", (_req: Request, res: Response) => {
    res.json({
      framework: "EU_AI_ACT_ART12_ART14",
      integrity: store.verifyAuditIntegrity(),
      events: store.listAuditEvents(500),
    });
  });

  app.get("/audit/export", (_req: Request, res: Response) => {
    const events = store.listAuditEvents(1000);
    const integrity = store.verifyAuditIntegrity();
    res.setHeader("Content-Disposition", `attachment; filename="countersign-ccd-eu-ai-act-audit.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      standard: "EU AI Act Articles 12 (Record-Keeping) & 14 (Human Oversight)",
      network: settler.network,
      cis8004Contract: `${CIS_8004_TESTNET_INDEX.toString()},${CIS_8004_TESTNET_SUBINDEX.toString()}`,
      policy: getPolicy(),
      chainIntegrity: integrity,
      events,
    });
  });

  return {
    app,
    deps: { store, cis8004, webauthn, otpStore, settler },
    getPolicy,
    setPolicy,
    broadcastSse,
  };
}
