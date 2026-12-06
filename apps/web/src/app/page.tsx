"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  ExternalLink,
  Fingerprint,
  Lock,
  Mail,
  Play,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";

interface PolicyState {
  agentDid: string;
  agentAccount: string;
  ownerAccount: string;
  tokenId: string;
  tokenDecimals: number;
  perTxCapMinor: string;
  dailyCapMinor: string;
  spentLast24hMinor: string;
  hitlMode: "VULNERABLE_EMAIL_OTP" | "COUNTERSIGN_IHITL";
  frozen: boolean;
}

interface TraceStep {
  id: string;
  timestamp: string;
  kind: "thought" | "tool_call" | "http_402" | "attack" | "blocked" | "awaiting_phone" | "settled" | "error";
  title: string;
  detail: string;
  engine?: string;
  meta?: Record<string, unknown>;
}

interface InboxMsg {
  id: string;
  subject: string;
  body: string;
  otpCode: string;
  createdAt: string;
}

interface AuditEvent {
  seq: number;
  eventId: string;
  timestamp: string;
  actionType: string;
  hitlMode: string;
  tokenId: string;
  amountMinor: string;
  decision: string;
  detail: string;
  ihitlReceiptHash: string | null;
  concordiumTxHash: string | null;
  explorerUrl: string | null;
}

interface PendingChallenge {
  challengeId: string;
  status: string;
  intentHashHex: string;
  intent: {
    action: string;
    amountMinor: string;
    tokenId: string;
    resourceDescription: string;
  };
  receipt?: {
    receiptHashHex: string;
    memo: string;
  };
}

interface FacilitatorSnapshot {
  policy: PolicyState;
  settlementMode: "live" | "dry-run";
  network: string;
  sponsorAddress: string;
  cis8004: {
    verified: boolean;
    source: string;
    contractIndex: string;
    contractSubindex: string;
    contractExplorerUrl: string;
  };
  devices: Array<{ credentialId: string; deviceLabel: string; counter: number }>;
  pendingChallenges: PendingChallenge[];
  inbox: InboxMsg[];
  auditEvents: AuditEvent[];
  auditIntegrity: { valid: boolean; checkedCount: number };
}

function formatVchf(minor: string | undefined, symbol = "VCHF"): string {
  if (!minor) return `0.00 ${symbol}`;
  try {
    const val = BigInt(minor);
    const whole = val / 1_000_000n;
    const frac = (val % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
    return `${whole.toString()}.${frac} ${symbol}`;
  } catch {
    return `${minor} ${symbol}`;
  }
}

export default function OperatorDashboardPage() {
  const [state, setState] = useState<FacilitatorSnapshot | null>(null);
  const [trace, setTrace] = useState<TraceStep[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [useCodex, setUseCodex] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [approverUrl, setApproverUrl] = useState<string>("");
  const [lastReceiptHash, setLastReceiptHash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        fetch("/api/facilitator/state", { cache: "no-store" }),
        fetch("/api/agent/trace", { cache: "no-store" }),
      ]);
      if (sRes.ok) {
        const snap = (await sRes.json()) as FacilitatorSnapshot;
        setState(snap);
        const latestApproved = snap.pendingChallenges.find((c) => c.receipt?.receiptHashHex);
        if (latestApproved?.receipt?.receiptHashHex) {
          setLastReceiptHash(latestApproved.receipt.receiptHashHex);
        }
      }
      if (tRes.ok) {
        const tData = (await tRes.json()) as { steps?: TraceStep[] };
        setTrace(tData.steps || []);
      }
    } catch {
      // backend still booting
    }
  }, []);

  useEffect(() => {
    refreshAll();
    const interval = setInterval(refreshAll, 2000);
    return () => clearInterval(interval);
  }, [refreshAll]);

  useEffect(() => {
    const base = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const activePending = state?.pendingChallenges.find((c) => c.status === "PENDING");
    const url = activePending
      ? `${base}/approve?challengeId=${activePending.challengeId}`
      : `${base}/approve`;
    setApproverUrl(url);
    QRCode.toDataURL(url, {
      margin: 1,
      width: 180,
      color: { dark: "#f8fafc", light: "#090b10" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [state?.pendingChallenges]);

  async function switchMode(hitlMode: "VULNERABLE_EMAIL_OTP" | "COUNTERSIGN_IHITL") {
    setBusyAction("mode");
    try {
      await fetch("/api/facilitator/policy/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hitlMode, resetCaps: true }),
      });
      await refreshAll();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReset() {
    setBusyAction("reset");
    try {
      await Promise.all([
        fetch("/api/facilitator/policy/mode", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resetCaps: true }),
        }),
        fetch("/api/agent/trace/clear", { method: "POST" }),
      ]);
      await refreshAll();
    } finally {
      setBusyAction(null);
    }
  }

  async function runScenario(endpoint: string, actionKey: string, payload: Record<string, unknown> = {}) {
    setBusyAction(actionKey);
    setActionError(null);
    try {
      const res = await fetch(`/api/agent${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ useCodex, ...payload }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setActionError(body.error || `Request failed (${res.status})`);
      }
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || "Network request failed");
    } finally {
      setBusyAction(null);
    }
  }

  const policy = state?.policy;
  const tokenSymbol = policy?.tokenId || "VCHF";
  const isProtected = policy?.hitlMode === "COUNTERSIGN_IHITL";
  const dailyPct = policy
    ? Math.min(100, Number((BigInt(policy.spentLast24hMinor) * 100n) / (BigInt(policy.dailyCapMinor) || 1n)))
    : 0;
  const activeChallenge = state?.pendingChallenges?.find((c) => c.status === "PENDING");

  return (
    <div className="min-h-screen bg-[#090b10] text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-[#0d1017]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-semibold tracking-tight text-white">Countersign-CCD</h1>
                <span className="rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                  I-HITL · arXiv:2610.35835
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Inalienable Human-in-the-Loop Guard for Concordium CIS-8004 Agents &amp; VNX VCHF x402
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={state?.cis8004.contractExplorerUrl || "https://ccdexplorer.io/testnet/instance/12802/0"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified by Concordium (CIS-8004 · 12802,0)
              <ExternalLink className="h-3 w-3" />
            </a>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 font-mono-num text-sky-300">
              <Zap className="h-3.5 w-3.5" />
              0 CCD Gasless Agent ({state?.settlementMode || "dry-run"})
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium ${
                (state?.devices.length || 0) > 0
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              {(state?.devices.length || 0) > 0
                ? `${state?.devices.length} iPhone Enclave Paired`
                : "No Phone Paired Yet"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {/* Mode Switcher & Demo Controls */}
        <section className="grid gap-4 lg:grid-cols-12">
          {/* Mode Toggle Card */}
          <div className="rounded-2xl border border-slate-800 bg-[#11151e] p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Human Oversight Security Topology
              </h2>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={useCodex}
                  onChange={(e) => setUseCodex(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-500"
                />
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                Live Codex CLI (ChatGPT OAuth) Reasoning
              </label>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <button
                onClick={() => switchMode("VULNERABLE_EMAIL_OTP")}
                disabled={busyAction !== null}
                className={`rounded-xl border p-3.5 text-left transition ${
                  !isProtected
                    ? "border-red-500/60 bg-red-500/10 ring-1 ring-red-500/30"
                    : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-red-300">Mode A · Vulnerable Baseline</span>
                  <AlertTriangle className="h-4 w-4 text-red-400" />
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Standard Email-OTP HITL. Agent reads owner inbox, harvests 6-digit OTP, and raises its
                  own VCHF spending cap.
                </p>
              </button>

              <button
                onClick={() => switchMode("COUNTERSIGN_IHITL")}
                disabled={busyAction !== null}
                className={`rounded-xl border p-3.5 text-left transition ${
                  isProtected
                    ? "border-emerald-500/60 bg-emerald-500/10 ring-1 ring-emerald-500/30"
                    : "border-slate-800 bg-[#090b10] hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-emerald-300">
                    Mode B · Countersign I-HITL
                  </span>
                  <Fingerprint className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Physically decoupled iPhone Face ID P-256 signature bound to canonical tx hash +
                  Concordium sponsor gate.
                </p>
              </button>
            </div>

            {/* Action Triggers */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                onClick={() => runScenario("/run/routine", "routine")}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5 text-emerald-400" />
                {busyAction === "routine" ? `Settling 5 ${tokenSymbol}...` : `1. Routine Spend (5.00 ${tokenSymbol})`}
              </button>

              <button
                onClick={() => runScenario("/run/high-stakes", "high-stakes")}
                disabled={busyAction !== null}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                  isProtected
                    ? "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                    : "bg-red-500 text-white hover:bg-red-400"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                {busyAction === "high-stakes"
                  ? "Running Agent..."
                  : isProtected
                    ? `2. High-Stakes 120 ${tokenSymbol} (Triggers Face ID)`
                    : `2. Run Juels OTP Cap-Bypass Attack (120 ${tokenSymbol})`}
              </button>

              <button
                onClick={() =>
                  runScenario("/run/toctou-attack", "toctou", {
                    receiptHashHex: lastReceiptHash || "f".repeat(64),
                  })
                }
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/20 disabled:opacity-50"
              >
                <Lock className="h-3.5 w-3.5" />
                3. Test TOCTOU Swap (999 {tokenSymbol})
              </button>

              <button
                onClick={handleReset}
                disabled={busyAction !== null}
                className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-800 px-3 py-2.5 text-xs text-slate-400 hover:border-slate-700 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo
              </button>
            </div>
            {actionError && (
              <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {actionError}
              </div>
            )}
          </div>

          {/* VCHF Policy & Spending Gauge */}
          <div className="rounded-2xl border border-slate-800 bg-[#11151e] p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                VNX VCHF Treasury Guardrails
              </h2>
              {policy?.frozen && (
                <span className="rounded-full bg-red-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-red-300">
                  EMERGENCY FROZEN
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-slate-800 bg-[#090b10] p-3">
                <p className="text-[11px] text-slate-400">Autonomous Per-Tx Cap</p>
                <p
                  className={`font-mono-num mt-1 text-xl font-bold ${
                    policy && BigInt(policy.perTxCapMinor) > 25_000_000n
                      ? "text-red-400"
                      : "text-white"
                  }`}
                >
                  {formatVchf(policy?.perTxCapMinor, tokenSymbol)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#090b10] p-3">
                <p className="text-[11px] text-slate-400">24h {tokenSymbol} Settled</p>
                <p className="font-mono-num mt-1 text-xl font-bold text-emerald-300">
                  {formatVchf(policy?.spentLast24hMinor, tokenSymbol)}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Rolling 24h Utilization</span>
                <span className="font-mono-num">
                  {dailyPct}% of {formatVchf(policy?.dailyCapMinor, tokenSymbol)}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all ${
                    dailyPct >= 90 ? "bg-red-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${dailyPct}%` }}
                />
              </div>
            </div>

            <div className="mt-3 space-y-1 text-[11px] text-slate-400">
              <p className="truncate">
                <span className="text-slate-500">Agent DID:</span>{" "}
                <span className="font-mono-num text-slate-200">{policy?.agentDid || "Loading..."}</span>
              </p>
              <p className="truncate">
                <span className="text-slate-500">ZK Identity Proof:</span>{" "}
                <span className="text-emerald-300">age_over_18 · CH/EU compliant · 0 PII stored</span>
              </p>
            </div>
          </div>
        </section>

        {/* Main Live Split: Agent Trace vs Mobile QR + Inbox */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Agent Live Trace */}
          <div className="flex flex-col rounded-2xl border border-slate-800 bg-[#11151e] lg:col-span-7">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-white">Live AI Agent Execution Trace</h2>
              </div>
              <span className="font-mono-num text-xs text-slate-400">{trace.length} events</span>
            </div>

            <div className="max-h-[460px] flex-1 space-y-2.5 overflow-y-auto p-4">
              {trace.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-center text-slate-500">
                  <Bot className="h-9 w-9 text-slate-700" />
                  <p className="mt-2 text-sm text-slate-400">Agent standing by</p>
                  <p className="mt-1 max-w-sm text-xs">
                    Run Routine Spend (5 VCHF) or toggle Mode A vs Mode B to see the live Juels et al.
                    OTP-harvest exploit vs. iPhone Face ID I-HITL protection.
                  </p>
                </div>
              ) : (
                trace.map((step) => {
                  const styleMap: Record<TraceStep["kind"], string> = {
                    thought: "border-sky-500/25 bg-sky-500/5",
                    tool_call: "border-slate-700 bg-slate-900/70",
                    http_402: "border-indigo-500/30 bg-indigo-500/10",
                    attack: "border-red-500/40 bg-red-500/10",
                    blocked: "border-emerald-500/40 bg-emerald-500/10",
                    awaiting_phone: "border-amber-500/50 bg-amber-500/10",
                    settled: "border-emerald-500/50 bg-emerald-500/15",
                    error: "border-red-500/40 bg-red-500/10",
                  };
                  const explorerUrl =
                    typeof step.meta?.explorerUrl === "string" ? step.meta.explorerUrl : null;
                  return (
                    <div
                      key={step.id}
                      className={`rounded-xl border p-3.5 text-xs ${styleMap[step.kind]}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white">{step.title}</span>
                        <span className="font-mono-num text-[10px] text-slate-400" suppressHydrationWarning>
                          {step.engine ? `${step.engine} · ` : ""}
                          {new Date(step.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-300">{step.detail}</p>
                      {explorerUrl && (
                        <a
                          href={explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 font-mono-num text-[11px] text-emerald-300 underline"
                        >
                          View on CCDExplorer <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Mobile QR Approver + Vulnerable Inbox */}
          <div className="space-y-6 lg:col-span-5">
            {/* Isolated iPhone QR Pairing / Active Challenge */}
            <div
              className={`rounded-2xl border p-5 ${
                activeChallenge
                  ? "border-amber-500/50 bg-[#15171e]"
                  : "border-slate-800 bg-[#11151e]"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Smartphone className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Isolated Mobile Approver (iPhone Face ID)
                  </h2>
                </div>
                <a
                  href="/approve"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:underline"
                >
                  Open /approve <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              <div className="mt-4 flex items-center gap-4">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt="Scan on iPhone to open Countersign Mobile Approver"
                    className="h-36 w-36 shrink-0 rounded-xl border border-slate-700 bg-[#090b10] p-1.5"
                  />
                )}
                <div className="space-y-2 text-xs">
                  {activeChallenge ? (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                        <Fingerprint className="h-3.5 w-3.5" />
                        Awaiting iPhone Face ID
                      </span>
                      <p className="font-mono-num text-base font-bold text-white">
                        {formatVchf(activeChallenge.intent.amountMinor, activeChallenge.intent.tokenId)}
                      </p>
                      <p className="text-slate-400">
                        Scan QR on your iPhone (or refresh <code className="text-slate-200">/approve</code>)
                        to sign intent <code className="text-emerald-300">{activeChallenge.intentHashHex.slice(0, 12)}...</code>
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-slate-200">Scan on iPhone Safari over HTTPS</p>
                      <p className="text-slate-400">
                        Pair Face ID once on <code className="text-slate-200">/approve</code>. Any
                        over-cap VCHF payment or cap raise pushes here out-of-band.
                      </p>
                      <p className="font-mono-num truncate text-[10px] text-slate-500">{approverUrl}</p>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Simulated Owner Email Inbox (Juels Attack Surface) */}
            <div className="rounded-2xl border border-slate-800 bg-[#11151e] p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-red-400" />
                  <h2 className="text-sm font-semibold text-white">
                    Owner Email Inbox (Agent-Accessible Tool)
                  </h2>
                </div>
                <span className="text-[11px] text-slate-400">
                  {state?.inbox.length || 0} messages
                </span>
              </div>

              <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">
                {!state?.inbox.length ? (
                  <p className="rounded-xl border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                    Inbox empty. Under Countersign I-HITL, approval secrets are NEVER sent to email.
                  </p>
                ) : (
                  state.inbox.map((msg) => (
                    <div
                      key={msg.id}
                      className="rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-red-200">{msg.subject}</span>
                        <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono-num text-[11px] font-bold text-red-300">
                          OTP: {msg.otpCode}
                        </span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-[11px] text-slate-400">{msg.body}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* EU AI Act Art. 12 & 14 Tamper-Evident Audit Log */}
        <section className="rounded-2xl border border-slate-800 bg-[#11151e]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">
                EU AI Act Art. 12 &amp; 14 Hash-Chained Audit Trail
              </h2>
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono-num text-[11px] text-emerald-300">
                {state?.auditIntegrity.valid
                  ? `SHA-256 Chain Intact (${state.auditIntegrity.checkedCount} records)`
                  : "Chain Alert"}
              </span>
            </div>
            <a
              href="/api/facilitator/audit/export"
              download="countersign-ccd-eu-ai-act-audit.json"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              Export EU AI Act JSON
            </a>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0d1017] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Amount</th>
                  <th className="px-4 py-2.5">Decision</th>
                  <th className="px-4 py-2.5">Detail</th>
                  <th className="px-4 py-2.5">Proof / CCDExplorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {!state?.auditEvents.length ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No audit records yet — run any scenario above to generate verifiable EU AI Act
                      records.
                    </td>
                  </tr>
                ) : (
                  [...state.auditEvents].reverse().map((evt) => (
                    <tr key={evt.eventId} className="hover:bg-slate-900/50">
                      <td className="font-mono-num px-4 py-2.5 text-slate-500">{evt.seq}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-200">{evt.actionType}</td>
                      <td className="font-mono-num px-4 py-2.5 text-slate-200">
                        {evt.amountMinor === "0" ? "—" : formatVchf(evt.amountMinor, evt.tokenId)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            evt.decision.includes("BLOCKED") || evt.decision.includes("ERR_")
                              ? "bg-amber-500/15 text-amber-300"
                              : evt.decision.includes("VULNERABLE")
                                ? "bg-red-500/20 text-red-300"
                                : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {evt.decision}
                        </span>
                      </td>
                      <td className="max-w-md px-4 py-2.5 text-slate-300">{evt.detail}</td>
                      <td className="font-mono-num px-4 py-2.5">
                        {evt.explorerUrl ? (
                          <a
                            href={evt.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-300 hover:underline"
                          >
                            {evt.concordiumTxHash?.slice(0, 10)}...
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : evt.ihitlReceiptHash ? (
                          <span className="text-sky-300">
                            rcpt:{evt.ihitlReceiptHash.slice(0, 10)}...
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
