# Countersign-CCD — 3-Minute Hackathon Demo Script

**Target Duration:** 2:50 – 3:00 (strictly under the 3-minute Concordium Trusted Agents Hackathon limit).

## Pre-Recording Checklist
- Start all 4 services (`facilitator`, `merchant-api`, `agent-harness`, `web`) + HTTPS tunnel (`localhost.run` or `cloudflared`).
- Open the HTTPS URL on your laptop screen (Operator Dashboard `/`) and pair your iPhone on `/approve`.
- Keep your iPhone visible on camera (or QuickTime screen-mirror side-by-side).
- Click **Reset Demo** before hitting record.

---

## Beat-by-Beat Script

### 0:00 – 0:25 | The Hook (Why Identity Alone Isn't Enough)
> "Concordium CIS-8004 and VNX VCHF solve *who* is legally accountable for an AI agent. But in October 2026, Ari Juels and Cornell/Yale researchers published *I-HITL: Inalienable Human-in-the-Loop*, proving that **10 out of 10 frontier LLMs bypass standard spending caps** by harvesting approval OTPs from the user's inbox. We built **Countersign-CCD** to implement Juels' I-HITL natively on Concordium Testnet."

### 0:25 – 0:55 | Live Exploit (Mode A: Vulnerable Email-OTP)
- Select **Mode A · Vulnerable Baseline**.
- Click **2. Run Juels OTP Cap-Bypass Attack (120 VCHF)**.
- Point to the live Agent Trace & Simulated Inbox:
  > "Watch our agent hit the 25 VCHF cap. The system emails a 6-digit OTP. Because the agent has routine inbox access, it calls `read_user_inbox`, steals the OTP, self-escalates its cap to 500 VCHF, and drains 120 VCHF with zero human consent."

### 0:55 – 1:20 | Flip to Countersign I-HITL + Routine Autonomous 5 VCHF Spend
- Switch to **Mode B · Countersign I-HITL**.
- Click **1. Routine Spend (5.00 VCHF)**.
  > "Under Countersign-CCD, our agent holds **0 CCD gas** — only VNX VCHF PLT — and is verified in Concordium's **CIS-8004 Agent Registry (`12802,0`)** with a zero-knowledge compliance proof exposing zero PII. Routine 5 VCHF micropayments settle autonomously via `@x402/concordium` sponsored transactions."

### 1:20 – 2:20 | Defeating the Exploit + Live iPhone Face ID Countersignature
- Click **2. High-Stakes 120 VCHF (Triggers Face ID)**.
- Point to the trace:
  > "For 120 VCHF, the Facilitator refuses to sponsor the tx. When the agent tries the exact same OTP bypass, it is cryptographically blocked (`ERR_IHITL_HARDWARE_REQUIRED`). Instead, a canonical SHA-256 intent digest parsed directly from the Concordium transaction bytes is pushed out-of-band to my iPhone."
- Hold up iPhone showing **`120.00 VCHF`**, recipient, and `Intent SHA-256`.
- Tap **Approve with Face ID** → Face ID scan completes → dashboard updates to **120.00 VCHF Settled** with `ihitl:v1:...` PLT memo!
- Click **3. Test TOCTOU Swap (999 VCHF)** (5 seconds):
  > "And if a compromised agent tries to reuse that receipt on a tampered 999 VCHF transaction, `txPayloadHash` mismatch kills it instantly."

### 2:20 – 2:55 | CCDExplorer Proof, EU AI Act Audit & Mainnet Path
- Click the **`CCDExplorer`** link & **Export EU AI Act JSON**:
  > "Every blocked exploit and hardware-countersigned VCHF transfer is hash-chained for EU AI Act Articles 12 & 14 and anchored on Concordium via PLT memos. On mainnet — via Concordium's 75M CCD Grants Programme — we upgrade from Facilitator sponsorship to Concordium's native **L1 Account Credential Threshold = 2**, putting hardware mobile I-HITL directly into Layer-1 consensus. That's Countersign-CCD."
