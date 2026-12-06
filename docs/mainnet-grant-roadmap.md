# Countersign-CCD — Mainnet & 75M CCD Grants Roadmap

## Why Enterprises Need Countersign-CCD on Concordium Mainnet

Regulated institutions in Switzerland and the EU cannot deploy autonomous AI treasury or procurement agents on anonymous chains — nor can they rely on software-only spending guardrails that frontier models routinely bypass (`arXiv:2610.35835`).

**Countersign-CCD** pairs **Concordium’s protocol-level ZK identity & CIS-8004 registry**, **VNX’s regulated Swiss Franc (`VCHF`) / Euro (`VEUR`) Protocol-Level Tokens**, and **hardware-isolated mobile I-HITL oversight** into a drop-in security layer for institutional AI agents.

---

## Phased Path to Production (Mainnet Milestones)

### Phase 1 — Testnet MVP (Completed for Hackathon, Dec 2026)
- `@x402/concordium` gas-sponsored `VCHF` PLT Facilitator with split-tier autonomous (`<= 25 VCHF`) vs. hardware-gated (`> 25 VCHF` / cap-raise) policy engine.
- Live CIS-8004 Agent Registry (`12802,0`) badge verification & zero-PII ZK compliance proof validation.
- Isolated iPhone/Android WebAuthn P-256 Secure Enclave (`UV=1`) Mobile Approver PWA with anti-TOCTOU `txPayloadHash` binding and atomic replay protection.
- Hash-chained EU AI Act Articles 12 & 14 audit export + `ihitl:v1` PLT transfer memo anchoring.

### Phase 2 — Native L1 Protocol Hardening (Grant Milestone 1 · Q1 2027)
- **Upgrade from Facilitator Sponsorship to Concordium Native Account Credential Threshold = 2:**
  - Today, gasless isolation (0 CCD agent wallet) guarantees the agent cannot self-broadcast without the Facilitator's sponsor signature.
  - On Mainnet, Concordium natively supports multi-credential accounts at L1 without custom smart-contract wallets. We bind **Credential 1 (Agent Execution Key)** + **Credential 2 (Hardware-Enclave Mobile / Concordium Mobile Wallet Key)** with threshold `2` for treasury vaults, ensuring that even a fully compromised Facilitator *and* compromised agent host cannot move high-value `VCHF` without physical human biometric approval.
- **Concordium Web3 ID Live Statement Verifier:** Full cryptographic verification of Concordium Web3 ID ZK proofs (FINMA/MiCA jurisdiction + corporate authority statements) directly inside the `x402` `concordium-identity` extension.

### Phase 3 — Multi-Currency Regulated Agent Treasury SDK (Grant Milestone 2 · Q2 2027)
- Open-source `@countersign-ccd/sdk` middleware for LangChain, OpenAI Agents SDK, Anthropic MCP, and Codex/Claude harnesses.
- Multi-currency VNX PLT treasury rules (`VCHF`, `VEUR`, `VGBP`) + dual-human M-of-N mobile countersignature policies for corporate boards and CFOs (`>= 10,000 VCHF` requires 2 mobile Face ID approvals).
- Native iOS/Android push notifications (APNs / FCM) + Apple Watch quick-reject kill switch.

### Phase 4 — Mainnet Institutional Pilot (Grant Milestone 3 · Q3 2027)
- Onboard 3–5 Swiss/EU fintechs and autonomous procurement platforms settling regulated `VCHF`/`VEUR` vendor & API invoices over `x402` with automated EU AI Act Art. 12/14 compliance reporting.
