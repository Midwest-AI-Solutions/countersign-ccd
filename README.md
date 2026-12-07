# Countersign-CCD

**Inalienable Human-in-the-Loop (I-HITL) Payment Guard for Concordium Trusted Agents & VNX `VCHF` x402 Payments**

Built for the **Concordium Trusted Agents Hackathon** (Concordium × Encode Club × VNX Global).

Implements the formal **I-HITL / Countersign** security architecture from Breckenridge, Vilardell, Wang, Zhang, and Ari Juels (*"I-HITL: Inalienable Human-in-the-Loop"*, October 2026, `arXiv:2610.35835`) natively on **Concordium Testnet**:

- **Concordium CIS-8004 Agent Registry (`12802,0`) + ZK Identity:** Proves a legally accountable, compliance-verified human owns the agent (`did:ccd`) without exposing PII.
- **Gasless Agent Isolation (`@x402/concordium` Sponsored Transactions):** The AI agent holds **0 CCD** (only regulated **VNX `VCHF` PLT**) and cannot unilaterally broadcast transactions on-chain.
- **Physically Decoupled Mobile Countersignature (iPhone Face ID / Touch ID):** Routine micro-spends (`<= 25.00 VCHF`) settle autonomously over HTTP `402`. Any over-cap `VCHF` spend or spending-cap raise is hard-blocked until the human countersigns the exact canonical `SHA-256` transaction intent digest using a non-exportable hardware Secure Enclave P-256 passkey (`UV=1`) on an isolated phone.
- **EU AI Act Art. 12 & 14 Tamper-Evident Audit Trail:** Hash-chained SQLite ledger + `ihitl:v1:<receiptHash>` PLT transfer memo anchoring publicly verifiable on **CCDExplorer**.

---

## Quick Start

```bash
pnpm install
pnpm build
pnpm test
```

### Run the Full Local Stack (4 Services)
Open terminals (or run `pnpm dev`):

```bash
# Terminal 1 — I-HITL x402 Facilitator (port 4020)
pnpm dev:facilitator

# Terminal 2 — Paid Swiss Intelligence Merchant API (port 4021)
pnpm dev:merchant

# Terminal 3 — AI Agent Harness (port 4022, supports Codex CLI ChatGPT OAuth)
pnpm --filter @countersign-ccd/agent-harness dev

# Terminal 4 — Operator Dashboard (/) + Mobile Face ID PWA (/approve) (port 3000)
pnpm dev:web
```

### Test Real iPhone Face ID Live (One Command!)
Because Next.js proxies `/api/facilitator/*`, `/api/merchant/*`, and `/api/agent/*` on port `3000`, expose port `3000` over HTTPS with **one command**:

```bash
# Option A (Zero install via SSH):
ssh -R 80:localhost:3000 nokey@localhost.run

# Option B (Cloudflare Quick Tunnel):
brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```

1. Open the generated `https://...` URL on your Mac (Operator Dashboard `/`).
2. Scan the on-screen QR code with your **iPhone camera** (opens `https://.../approve` in iOS Safari).
3. Tap **Pair This Phone (Face ID / Touch ID)**.
4. On your Mac, run **Mode A (Vulnerable Email-OTP)** to watch the agent harvest the OTP from the owner's inbox and escalate its own cap from `25 VCHF` → `500 VCHF`.
5. Switch to **Mode B (Countersign I-HITL)**, click **High-Stakes 120 VCHF**, watch the OTP bypass fail (`ERR_IHITL_HARDWARE_REQUIRED`), approve with **Face ID** on your iPhone, and watch the `120.00 VCHF` transaction settle with a hardware-signed `ihitl:v1` memo!

### Going Live on Concordium Testnet (`VCHF` PLT)

```bash
cp .env.example .env
pnpm setup:wallets    # Shows 4-step Concordium Testnet wallet + VCHF setup
pnpm check:vchf       # Queries live Concordium Testnet gRPC (grpc.testnet.concordium.com:20000)
pnpm register:agent   # Generates SHA-256 CIS-8004 agent-card.json & checks MCP badge API
```

Set `CONCORDIUM_SETTLEMENT_MODE=live` in `.env` once your Sponsor (CCD) and Agent (0 CCD + VCHF) testnet keys are populated.

---

## Live Concordium Testnet On-Chain Proofs

| Proof | Concordium Testnet Reference |
|---|---|
| **Permanent Live Demo URL (AWS)** | **https://countersign-ccd.eatwyg1gxyxbc.us-east-1.cs.amazonlightsail.com** (Operator Dashboard `/` · Mobile Face ID Approver `/approve`) |
| **CIS-8004 Verified Agent Badge** | **Agent `#1838`** · `ccd:4221332d34e1694168c2a0c0b3fd0f27/cis-2:JyP9Ukn5ZnJhPE2jXMiYQ` ([Contract `#12802`](https://ccdexplorer.io/testnet/instance/12802/0) · [Live Badge Check](https://agent-registry-mcp.concordium.com/v1/badge-check/JyP9Ukn5ZnJhPE2jXMiYQ)) |
| **Gasless Agent Account (`0.00 CCD`)** | `4poHUAYehTDWJjmiW3nmQCNcvt6wifTc1T3RGw9etqLSMTRGWg` ([CCDExplorer](https://ccdexplorer.io/testnet/account/4poHUAYehTDWJjmiW3nmQCNcvt6wifTc1T3RGw9etqLSMTRGWg)) |
| **Sponsor / Facilitator Account** | `2xtnwmmy8GZiqv3wCh7QrdVQhdyeXDavXWfkfzgDyzwph1oVwH` ([CCDExplorer](https://ccdexplorer.io/testnet/account/2xtnwmmy8GZiqv3wCh7QrdVQhdyeXDavXWfkfzgDyzwph1oVwH)) |
| **Live Autonomous x402 PLT Tx (`5.00`)** | [`61fc3f8b...49df8d7b`](https://ccdexplorer.io/testnet/transaction/61fc3f8b3d018719a13356a5c6ec6987828116c16ac07bcf2e9b649549df8d7b) (gasless agent paid `5.00 PLT`, sponsor paid CCD gas) |
| **Live iPhone Face ID I-HITL Tx (`120.00`)** | [`cd3ff699...f33b42d`](https://ccdexplorer.io/testnet/transaction/cd3ff69900b319fc3bea1c5481d3c9cbad25fe998dc00e3013ba15b94f33b42d) (countersigned by real iPhone Secure Enclave `UV=1`, receipt `ihitl:v1:690eefee4990d6d8ded188fc3657d223`) |

---

## Security Guarantees Verified by Automated Tests (`pnpm test`)

| Attack Class | Vulnerable Email-OTP Baseline | Countersign-CCD I-HITL |
|---|---|---|
| **Juels et al. Inbox OTP Theft** | Agent reads inbox, steals OTP, raises cap to `500 VCHF` | Hard-blocked (`403 ERR_IHITL_HARDWARE_REQUIRED`) |
| **TOCTOU Parameter Swap** (`120 -> 999 VCHF`) | N/A | Rejected (`403 ERR_IHITL_TOCTOU_AMOUNT_MISMATCH`) |
| **Receipt Replay Attack** | N/A | Rejected (`403 ERR_IHITL_RECEIPT_REPLAYED`) |
| **Strong I-HITL (`UV=0` Software Delegator)** | N/A | Rejected (`403 ERR_WEBAUTHN_VERIFY_FAILED`) |
| **Unverified CIS-8004 Agent** | N/A | Rejected (`403 ERR_CIS8004_UNVERIFIED`) |

See [docs/demo-script-3min.md](docs/demo-script-3min.md) and [docs/mainnet-grant-roadmap.md](docs/mainnet-grant-roadmap.md) for hackathon submission materials.
