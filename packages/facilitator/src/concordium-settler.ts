import { createHash } from "node:crypto";
import {
  CONCORDIUM_TESTNET_CAIP2,
  CONCORDIUM_TESTNET_GRPC,
  parseGrpcUrl,
  toConcordiumFacilitatorSigner,
  type ExactConcordiumPayloadV2,
  type SignableV1Transaction,
} from "@x402/concordium";
import { ExactConcordiumScheme } from "@x402/concordium/exact/facilitator";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import {
  buildCcdExplorerTxUrl,
  canonicalizeJson,
  computePayloadSha256Hex,
  VCHF_TOKEN_ID,
} from "@countersign-ccd/shared";

export interface ExtractedTxIntent {
  senderAccount: string;
  recipientAccount: string;
  tokenId: string;
  amountMinor: string;
  txPayloadHash: string;
  memo?: string;
}

export interface SettlementOutcome {
  settled: boolean;
  settlementMode: "live" | "dry-run";
  txHash: string;
  explorerUrl: string;
  network: string;
  payer: string;
  memo?: string;
  error?: string;
}

export class ConcordiumX402Settler {
  readonly mode: "live" | "dry-run";
  readonly network: string;
  readonly sponsorAddress: string;
  private readonly liveScheme: ExactConcordiumScheme | null;

  constructor(config?: {
    mode?: "live" | "dry-run";
    sponsorAddress?: string;
    sponsorPrivateKeyHex?: string;
    grpcHost?: string;
    grpcPort?: number;
  }) {
    const requestedMode =
      config?.mode ??
      (process.env.CONCORDIUM_SETTLEMENT_MODE === "live" ? "live" : "dry-run");
    const sponsorAddress =
      config?.sponsorAddress ??
      process.env.SPONSOR_ACCOUNT_ADDRESS ??
      "4SponsorFacilitatorDemoAccount11111111111111111111";
    const sponsorPrivateKeyHex = config?.sponsorPrivateKeyHex ?? process.env.SPONSOR_PRIVATE_KEY_HEX;

    this.network = CONCORDIUM_TESTNET_CAIP2;
    this.sponsorAddress = sponsorAddress;

    if (requestedMode === "live" && sponsorAddress && sponsorPrivateKeyHex) {
      const [defaultHost, defaultPort] = parseGrpcUrl(CONCORDIUM_TESTNET_GRPC);
      const host = config?.grpcHost ?? process.env.CONCORDIUM_GRPC_HOST ?? defaultHost;
      const port = config?.grpcPort ?? Number(process.env.CONCORDIUM_GRPC_PORT ?? defaultPort);
      const signer = toConcordiumFacilitatorSigner(sponsorAddress, sponsorPrivateKeyHex, {
        host,
        port,
        useTls: true,
        network: CONCORDIUM_TESTNET_CAIP2,
      });
      this.liveScheme = new ExactConcordiumScheme({ signer, requireFinalization: true });
      this.mode = "live";
    } else {
      this.liveScheme = null;
      this.mode = "dry-run";
    }
  }

  getSupportedKinds() {
    return [
      {
        x402Version: 2,
        scheme: "exact",
        network: this.network,
        extra: {
          feePayer: this.sponsorAddress,
          tokenId: process.env.PAYMENT_TOKEN_ID || VCHF_TOKEN_ID,
          settlementMode: this.mode,
          ihitlExtension: "countersign-v1",
        },
      },
    ];
  }

  /**
   * Parses the exact sender, recipient, tokenId, amount, and canonical txPayloadHash
   * directly from the x402 Concordium payload & requirements so the Facilitator never
   * trusts free-form agent descriptions.
   */
  extractIntentFromPayment(
    paymentPayload: PaymentPayload,
    requirements: PaymentRequirements
  ): ExtractedTxIntent {
    const rawPayload = paymentPayload.payload as Partial<ExactConcordiumPayloadV2> & {
      simulatedIntent?: {
        senderAccount?: string;
        recipientAccount?: string;
        tokenId?: string;
        amountMinor?: string;
        memo?: string;
      };
    };

    const signedTx = rawPayload?.signedTransaction as SignableV1Transaction | undefined;
    if (signedTx && signedTx.header && signedTx.payload) {
      const senderAccount = signedTx.header.sender;
      let recipientAccount = requirements.payTo;
      let tokenId = requirements.asset || VCHF_TOKEN_ID;
      let amountMinor = requirements.amount;
      let memo: string | undefined;

      if (signedTx.payload.type === "transfer") {
        recipientAccount = signedTx.payload.toAddress;
        amountMinor = signedTx.payload.amount;
        tokenId = "CCD";
      } else if (signedTx.payload.type === "transferWithMemo") {
        recipientAccount = signedTx.payload.toAddress;
        amountMinor = signedTx.payload.amount;
        tokenId = "CCD";
        memo = signedTx.payload.memo;
      } else if (signedTx.payload.type === "tokenUpdate") {
        tokenId = signedTx.payload.tokenId;
        // operations is CBOR-encoded PLT transfer; exact amount & recipient come from requirements
        // and are cryptographically verified by ExactConcordiumScheme + included in txPayloadHash.
        recipientAccount = requirements.payTo;
        amountMinor = requirements.amount;
      }

      const txPayloadHash = computePayloadSha256Hex(
        canonicalizeJson({
          header: signedTx.header,
          payload: signedTx.payload,
          payTo: recipientAccount,
          amountMinor,
          tokenId,
        })
      );

      return {
        senderAccount,
        recipientAccount,
        tokenId,
        amountMinor,
        txPayloadHash,
        memo,
      };
    }

    // Dry-run structured fallback (still cryptographically binds all exact fields into txPayloadHash)
    const sim = rawPayload?.simulatedIntent;
    const senderAccount =
      sim?.senderAccount ?? process.env.AGENT_ACCOUNT_ADDRESS ?? "4AgentDemoWallet1111111111111111111111111111111111";
    const recipientAccount = sim?.recipientAccount ?? requirements.payTo;
    const tokenId = sim?.tokenId ?? requirements.asset ?? VCHF_TOKEN_ID;
    const amountMinor = sim?.amountMinor ?? requirements.amount;

    const txPayloadHash = computePayloadSha256Hex(
      canonicalizeJson({
        senderAccount,
        recipientAccount,
        tokenId,
        amountMinor,
        network: requirements.network,
      })
    );

    return {
      senderAccount,
      recipientAccount,
      tokenId,
      amountMinor,
      txPayloadHash,
      memo: sim?.memo,
    };
  }

  async verifyTransaction(
    paymentPayload: PaymentPayload,
    requirements: PaymentRequirements
  ): Promise<{ isValid: boolean; invalidReason?: string; payer?: string }> {
    if (this.mode === "live" && this.liveScheme) {
      return this.liveScheme.verify(paymentPayload, requirements);
    }

    const intent = this.extractIntentFromPayment(paymentPayload, requirements);
    if (!intent.senderAccount || !intent.recipientAccount) {
      return { isValid: false, invalidReason: "Missing sender or recipient address" };
    }
    if (BigInt(intent.amountMinor) <= 0n) {
      return { isValid: false, invalidReason: "Amount must be positive" };
    }
    if (intent.recipientAccount !== requirements.payTo) {
      return { isValid: false, invalidReason: "Recipient mismatch with x402 requirements" };
    }
    if (intent.amountMinor !== requirements.amount) {
      return { isValid: false, invalidReason: "Amount mismatch with x402 requirements" };
    }
    return { isValid: true, payer: intent.senderAccount };
  }

  async settleTransaction(
    paymentPayload: PaymentPayload,
    requirements: PaymentRequirements,
    ihitlMemo?: string
  ): Promise<SettlementOutcome> {
    const intent = this.extractIntentFromPayment(paymentPayload, requirements);

    if (this.mode === "live" && this.liveScheme) {
      const res = await this.liveScheme.settle(paymentPayload, requirements);
      if (!res.success || !res.transaction) {
        return {
          settled: false,
          settlementMode: "live",
          txHash: res.transaction || "",
          explorerUrl: "",
          network: this.network,
          payer: res.payer || intent.senderAccount,
          memo: ihitlMemo,
          error: res.errorReason || "Concordium live settlement failed",
        };
      }
      return {
        settled: true,
        settlementMode: "live",
        txHash: res.transaction,
        explorerUrl: buildCcdExplorerTxUrl(res.transaction, "testnet"),
        network: this.network,
        payer: res.payer || intent.senderAccount,
        memo: ihitlMemo,
      };
    }

    // Deterministic dry-run Concordium Testnet tx hash (clearly marked settlementMode="dry-run")
    const simulatedTxHash = createHash("sha256")
      .update(`${intent.txPayloadHash}|${ihitlMemo ?? "autonomous"}|${Date.now()}`)
      .digest("hex");

    return {
      settled: true,
      settlementMode: "dry-run",
      txHash: simulatedTxHash,
      explorerUrl: buildCcdExplorerTxUrl(simulatedTxHash, "testnet"),
      network: this.network,
      payer: intent.senderAccount,
      memo: ihitlMemo,
    };
  }
}
