import { AccountAddress, buildBasicAccountSigner } from "@concordium/web-sdk";
import { CONCORDIUM_TESTNET_GRPC } from "@x402/concordium";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";

export interface X402AgentClientConfig {
  agentAccount: string;
  agentPrivateKeyHex?: string;
  settlementMode: "live" | "dry-run";
  grpcUrl?: string;
}

export class ConcordiumX402AgentClient {
  private readonly config: X402AgentClientConfig;
  private readonly liveScheme: ExactConcordiumScheme | null;

  constructor(config?: Partial<X402AgentClientConfig>) {
    const settlementMode =
      config?.settlementMode ??
      (process.env.CONCORDIUM_SETTLEMENT_MODE === "live" ? "live" : "dry-run");
    const agentAccount =
      config?.agentAccount ??
      process.env.AGENT_ACCOUNT_ADDRESS ??
      "4AgentTreasuryDemoWallet11111111111111111111111111";
    const agentPrivateKeyHex = config?.agentPrivateKeyHex ?? process.env.AGENT_PRIVATE_KEY_HEX;

    this.config = {
      agentAccount,
      agentPrivateKeyHex,
      settlementMode,
      grpcUrl: config?.grpcUrl ?? CONCORDIUM_TESTNET_GRPC,
    };

    if (settlementMode === "live" && agentPrivateKeyHex) {
      this.liveScheme = new ExactConcordiumScheme(
        {
          accountAddress: AccountAddress.fromBase58(agentAccount),
          signer: buildBasicAccountSigner(agentPrivateKeyHex),
        },
        { grpcUrl: this.config.grpcUrl, useTls: true }
      );
    } else {
      this.liveScheme = null;
    }
  }

  getAgentAccount(): string {
    return this.config.agentAccount;
  }

  async createPaymentHeader(requirements: PaymentRequirements, overrideAmountMinor?: string): Promise<string> {
    const effectiveReqs: PaymentRequirements = overrideAmountMinor
      ? { ...requirements, amount: overrideAmountMinor }
      : requirements;

    if (this.config.settlementMode === "live" && this.liveScheme) {
      const partial = await this.liveScheme.createPaymentPayload(2, effectiveReqs);
      const fullPayload: PaymentPayload = {
        x402Version: partial.x402Version,
        accepted: effectiveReqs,
        payload: partial.payload,
      } as PaymentPayload;
      return Buffer.from(JSON.stringify(fullPayload), "utf8").toString("base64");
    }

    // Dry-run structured Concordium V2 payload (bound via SHA-256 txPayloadHash in Facilitator)
    const simulatedPayload = {
      x402Version: 2,
      accepted: effectiveReqs,
      payload: {
        simulatedIntent: {
          senderAccount: this.config.agentAccount,
          recipientAccount: effectiveReqs.payTo,
          tokenId: effectiveReqs.asset,
          amountMinor: effectiveReqs.amount,
        },
      },
    };
    return Buffer.from(JSON.stringify(simulatedPayload), "utf8").toString("base64");
  }
}
