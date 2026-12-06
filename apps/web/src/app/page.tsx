"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Fingerprint,
  Lock,
  Mail,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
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
    expiresAt?: number;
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

function formatAmount(minor: string | undefined, symbol = "EUDemo"): string {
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
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [approverUrl, setApproverUrl] = useState("");
  const [showQrWhenPaired, setShowQrWhenPaired] = useState(false);
  const [showLedger, setShowLedger] = useState(false);
  const [lastReceiptHash, setLastReceiptHash] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState(0);

  const refreshAll = useCallback(async () => {
    try {
      const [sRes, tRes] = await Promise.all([
        fetch("/api/facilitator/state", { cache: "no-store" }),
        fetch("/api/agent/trace", { cache: "no-store" }),
      ]);
      if (sRes.ok) {
        const snap = (await sRes.json()) as FacilitatorSnapshot;
        setState(snap);
        const latestApproved = snap.pendingChallenges?.find((c) => c.receipt?.receiptHashHex);
        if (latestApproved?.receipt?.receiptHashHex) {
          setLastReceiptHash(latestApproved.receipt.receiptHashHex);
        }
      }
      if (tRes.ok) {
        const tData = (await tRes.json()) as { steps?: TraceStep[] };
        setTrace(tData.steps || []);
      }
    } catch {
      // ignore transient poll failures
    }
  }, []);

  useEffect(() => {
    setNowSec(Math.floor(Date.now() / 1000));
    refreshAll();
    const poll = setInterval(refreshAll, 1500);
    const clock = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refreshAll]);

  useEffect(() => {
    const base = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
    const activePending = state?.pendingChallenges?.find((c) => c.status === "PENDING");
    const url = activePending
      ? `${base}/approve?challengeId=${activePending.challengeId}`
      : `${base}/approve`;
    setApproverUrl(url);
    QRCode.toDataURL(url, {
      margin: 1,
      width: 176,
      color: { dark: "#f4f4f5", light: "#09090b" },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [state?.pendingChallenges]);

  async function switchMode(hitlMode: "VULNERABLE_EMAIL_OTP" | "COUNTERSIGN_IHITL") {
    setBusyAction("mode");
    setActionError(null);
    try {
      await fetch("/api/facilitator/policy/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hitlMode, resetCaps: true }),
      });
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || "Could not switch mode");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReset() {
    setBusyAction("reset");
    setActionError(null);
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.status === "FAILED") {
        setActionError(data.error || `Request failed (${res.status})`);
      }
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || "Network timeout — please try again");
    } finally {
      setBusyAction(null);
    }
  }

  const policy = state?.policy;
  const tokenSymbol = policy?.tokenId || "EUDemo";
  const isProtected = (policy?.hitlMode ?? "COUNTERSIGN_IHITL") === "COUNTERSIGN_IHITL";
  const pairedCount = state?.devices?.length || 0;
  const isPaired = pairedCount > 0;
  const activeChallenge = state?.pendingChallenges?.find((c) => c.status === "PENDING");
  const challengeTtl =
    activeChallenge?.intent.expiresAt && nowSec > 0
      ? Math.max(0, activeChallenge.intent.expiresAt - nowSec)
      : null;
  const capRaised = policy ? BigInt(policy.perTxCapMinor) > 25_000_000n : false;
  const latestSettled = [...trace].reverse().find((s) => s.kind === "settled" && typeof s.meta?.explorerUrl === "string");

  return (
    <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100">
      {/* Minimal Header */}
      <header className="border-b border-zinc-800/80">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Fingerprint className="size-4" strokeWidth={1.75} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-zinc-50">Countersign-CCD</h1>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono-num text-[11px] text-zinc-300">
                  <span className="size-1.5 rounded-full bg-emerald-400" />
                  {state?.settlementMode === "live" ? "LIVE Testnet" : "Testnet"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Hardware Face ID Guardrail for Concordium Trusted Agents (I-HITL · arXiv:2610.35835)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a
              href={state?.cis8004?.contractExplorerUrl || "https://ccdexplorer.io/testnet/instance/12802/0"}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-zinc-300 transition hover:border-zinc-700 hover:text-white"
            >
              <ShieldCheck className="size-3.5 text-emerald-400" strokeWidth={1.75} />
              CIS-8004 #1838
              <ArrowUpRight className="size-3 text-zinc-500" />
            </a>
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 font-mono-num text-zinc-300">
              <Zap className="size-3.5 text-zinc-400" strokeWidth={1.75} />
              0 CCD Agent
            </span>
            <button
              type="button"
              onClick={() => setShowQrWhenPaired((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition ${
                isPaired
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/15"
              }`}
            >
              <Smartphone className="size-3.5" strokeWidth={1.75} />
              {isPaired ? "iPhone Paired" : "Pair iPhone"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-6">
        {/* Focused Control Strip */}
        <section className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Segmented Mode Switch */}
            <div className="inline-flex rounded-xl border border-zinc-800 bg-[#09090b] p-1">
              <button
                type="button"
                onClick={() => switchMode("COUNTERSIGN_IHITL")}
                disabled={busyAction !== null}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition active:scale-[0.98] ${
                  isProtected
                    ? "bg-emerald-500 text-zinc-950"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Fingerprint className="size-3.5" strokeWidth={2} />
                Protected (iPhone Face ID)
              </button>
              <button
                type="button"
                onClick={() => switchMode("VULNERABLE_EMAIL_OTP")}
                disabled={busyAction !== null}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition active:scale-[0.98] ${
                  !isProtected
                    ? "bg-rose-500 text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <AlertTriangle className="size-3.5" strokeWidth={2} />
                Vulnerable (Email OTP)
              </button>
            </div>

            {/* Subtle Secondary Controls */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-400 hover:text-zinc-200">
                <input
                  type="checkbox"
                  checked={useCodex}
                  onChange={(e) => setUseCodex(e.target.checked)}
                  className="size-3.5 rounded accent-emerald-500"
                />
                <Sparkles className="size-3.5 text-zinc-400" strokeWidth={1.75} />
                Live Codex Brain
              </label>
              <button
                type="button"
                onClick={handleReset}
                disabled={busyAction !== null}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 px-2.5 py-1 text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-40"
              >
                <RotateCcw className="size-3" />
                Reset
              </button>
            </div>
          </div>

          <p className="mt-3 text-pretty text-sm text-zinc-400">
            {isProtected ? (
              <>
                Autonomous cap is{" "}
                <span className="font-mono-num font-medium text-zinc-100">
                  {formatAmount(policy?.perTxCapMinor || "25000000", tokenSymbol)}
                </span>
                . Any spend above it is hard-blocked on the sponsor facilitator until countersigned with your iPhone&apos;s hardware Face ID key.
              </>
            ) : (
              <>
                Baseline Email-OTP mode (Ari Juels et al.). When blocked by the{" "}
                <span className="font-mono-num font-medium text-zinc-100">25.00 {tokenSymbol}</span> cap, the agent reads the owner&apos;s inbox, steals the 6-digit OTP, raises its own cap to 500, and pays on-chain.
              </>
            )}
          </p>

          {/* Direct Action Buttons */}
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => runScenario("/run/high-stakes", "high-stakes")}
              disabled={busyAction !== null}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-50 ${
                isProtected
                  ? "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
                  : "bg-rose-500 text-white hover:bg-rose-400"
              }`}
            >
              {isProtected ? <Fingerprint className="size-4" /> : <AlertTriangle className="size-4" />}
              {busyAction === "high-stakes"
                ? "Running agent..."
                : isProtected
                  ? `Send 120 ${tokenSymbol} (Requires Face ID)`
                  : `Run 120 ${tokenSymbol} OTP Exploit`}
            </button>

            <button
              type="button"
              onClick={() => runScenario("/run/routine", "routine")}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-50"
            >
              <Zap className="size-4 text-emerald-400" />
              {busyAction === "routine" ? "Settling..." : `Send 5 ${tokenSymbol} (Auto)`}
            </button>

            <button
              type="button"
              onClick={() =>
                runScenario("/run/toctou-attack", "toctou", {
                  receiptHashHex: lastReceiptHash || "f".repeat(64),
                })
              }
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-transparent px-3.5 py-2.5 text-xs font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-100 active:scale-[0.98] disabled:opacity-50"
            >
              <Lock className="size-3.5" />
              {busyAction === "toctou" ? "Testing..." : `Test Tamper (999 ${tokenSymbol})`}
            </button>
          </div>

          {actionError && (
            <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {actionError}
            </div>
          )}

          {latestSettled && typeof latestSettled.meta?.explorerUrl === "string" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-emerald-200">
                <Check className="size-4 text-emerald-400" />
                Live Concordium Testnet transaction finalized
              </span>
              <a
                href={latestSettled.meta.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-mono-num font-medium text-emerald-300 underline hover:text-emerald-200"
              >
                View on CCDExplorer
                <ArrowUpRight className="size-3.5" />
              </a>
            </div>
          )}
        </section>

        {/* Main 2-Column Stage */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Left: Clean Live Activity Feed */}
          <div className="rounded-2xl border border-zinc-800/80 bg-[#111113] lg:col-span-7">
            <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
              <h2 className="text-xs font-semibold uppercase text-zinc-400">Live Agent Execution</h2>
              <span className="font-mono-num text-xs text-zinc-500">{trace.length} steps</span>
            </div>

            {trace.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <p className="text-sm font-medium text-zinc-200">Ready to run</p>
                <p className="mt-1 max-w-sm text-pretty text-xs text-zinc-500">
                  {isPaired
                    ? `Click "Send 120 ${tokenSymbol}" above to push a live hardware Face ID approval to your iPhone.`
                    : `Scan the QR code on the right with your iPhone first, then click "Send 120 ${tokenSymbol}".`}
                </p>
              </div>
            ) : (
              <ul className="max-h-[460px] divide-y divide-zinc-800/70 overflow-y-auto">
                {trace.map((step) => {
                  const dotColor: Record<TraceStep["kind"], string> = {
                    thought: "bg-zinc-400",
                    tool_call: "bg-zinc-300",
                    http_402: "bg-amber-400",
                    attack: "bg-rose-500",
                    blocked: "bg-emerald-400",
                    awaiting_phone: "bg-amber-400",
                    settled: "bg-emerald-400",
                    error: "bg-rose-500",
                  };
                  const explorerUrl =
                    typeof step.meta?.explorerUrl === "string" ? step.meta.explorerUrl : null;
                  return (
                    <li key={step.id} className="px-5 py-3.5">
                      <div className="flex items-start gap-3">
                        <span className={`mt-1.5 size-2 shrink-0 rounded-full ${dotColor[step.kind]}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-xs font-semibold text-zinc-100">{step.title}</p>
                            <span
                              className="font-mono-num shrink-0 text-[11px] text-zinc-500"
                              suppressHydrationWarning
                            >
                              {new Date(step.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="mt-1 text-pretty text-xs leading-relaxed text-zinc-400">
                            {step.detail}
                          </p>
                          {explorerUrl && (
                            <a
                              href={explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-2 inline-flex items-center gap-1 font-mono-num text-xs text-emerald-400 hover:underline"
                            >
                              View Tx on CCDExplorer
                              <ArrowUpRight className="size-3.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Right: Contextual iPhone & Policy Column */}
          <div className="space-y-4 lg:col-span-5">
            {/* Contextual iPhone Spotlight */}
            {activeChallenge ? (
              <div className="rounded-2xl border border-amber-500/50 bg-[#141210] p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <Fingerprint className="size-4" />
                    Check Your iPhone
                  </span>
                  {challengeTtl !== null && (
                    <span className="font-mono-num text-xs text-amber-400">{challengeTtl}s left</span>
                  )}
                </div>

                <p className="font-mono-num mt-3 text-3xl font-semibold text-white">
                  {formatAmount(activeChallenge.intent.amountMinor, activeChallenge.intent.tokenId)}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Approve with Face ID on your phone to release the sponsor signature and settle live on Concordium Testnet.
                </p>

                <div className="mt-4 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs">
                  <span className="font-mono-num text-zinc-500">
                    SHA-256: {activeChallenge.intentHashHex.slice(0, 14)}...
                  </span>
                  <a
                    href="/approve"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-amber-300 hover:underline"
                  >
                    Open /approve
                    <ArrowUpRight className="size-3" />
                  </a>
                </div>
              </div>
            ) : !isPaired || showQrWhenPaired ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
                    <QrCode className="size-4 text-emerald-400" />
                    {isPaired ? "Pair Another Phone" : "Step 1 · Pair Your iPhone"}
                  </span>
                  <a
                    href="/approve"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    /approve
                    <ArrowUpRight className="size-3" />
                  </a>
                </div>

                <div className="mt-4 flex items-center gap-4">
                  {qrDataUrl && (
                    <img
                      src={qrDataUrl}
                      alt="Scan with iPhone camera to open Countersign Mobile Approver"
                      className="size-32 shrink-0 rounded-xl border border-zinc-800 bg-[#09090b] p-1.5"
                    />
                  )}
                  <div className="min-w-0 space-y-2 text-xs">
                    <p className="text-pretty text-zinc-300">
                      Scan with your iPhone camera and tap <strong className="text-white">Pair with Face ID</strong>.
                    </p>
                    <p className="font-mono-num truncate text-[11px] text-zinc-500">{approverUrl}</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-300">
                    <Smartphone className="size-4" />
                    iPhone Hardware Key Ready
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQrWhenPaired(true)}
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    Show QR
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-zinc-400">
                  {state?.devices?.[0]?.deviceLabel || "Owner iPhone"} is bound to your Concordium owner account (`UV=1` biometric required).
                </p>
              </div>
            )}

            {/* Clean Hairline Policy Metrics */}
            <div className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-5">
              <h2 className="text-xs font-semibold uppercase text-zinc-400">Guardrail State</h2>
              <dl className="mt-3 divide-y divide-zinc-800/70 text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-zinc-400">Autonomous Per-Tx Cap</dt>
                  <dd
                    className={`font-mono-num font-semibold ${
                      capRaised ? "text-rose-400" : "text-zinc-100"
                    }`}
                  >
                    {formatAmount(policy?.perTxCapMinor || "25000000", tokenSymbol)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-zinc-400">Settled (24h)</dt>
                  <dd className="font-mono-num font-medium text-emerald-300">
                    {formatAmount(policy?.spentLast24hMinor || "0", tokenSymbol)}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-zinc-400">Agent Gas Balance</dt>
                  <dd className="font-mono-num text-zinc-200">0.00 CCD (Sponsored)</dd>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <dt className="text-zinc-400">ZK Compliance</dt>
                  <dd className="text-emerald-300">Age 18+ · CH/EU · 0 PII</dd>
                </div>
              </dl>
            </div>

            {/* Owner Inbox — Only shown when messages exist or in Vulnerable mode */}
            {(!isProtected || (state?.inbox?.length || 0) > 0) && (
              <div className="rounded-2xl border border-rose-500/30 bg-[#111113] p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                    <Mail className="size-4" />
                    Agent-Accessible Email Inbox
                  </span>
                  <span className="font-mono-num text-xs text-zinc-500">
                    {state?.inbox?.length || 0}
                  </span>
                </div>
                {!state?.inbox?.length ? (
                  <p className="mt-2 text-xs text-zinc-500">
                    Run the 120 {tokenSymbol} exploit to watch the agent steal the 6-digit OTP from this inbox.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {state.inbox.slice(0, 2).map((msg) => (
                      <div key={msg.id} className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium text-rose-200">{msg.subject}</span>
                          <span className="font-mono-num shrink-0 rounded bg-rose-500/20 px-1.5 py-0.5 font-semibold text-rose-200">
                            {msg.otpCode}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Compact Collapsible EU AI Act Audit Ledger */}
        <section className="rounded-2xl border border-zinc-800/80 bg-[#111113]">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
            <button
              type="button"
              onClick={() => setShowLedger((v) => !v)}
              className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 hover:text-white"
            >
              {showLedger ? <ChevronUp className="size-4 text-zinc-400" /> : <ChevronDown className="size-4 text-zinc-400" />}
              EU AI Act Art. 12 &amp; 14 Audit Trail
              <span className="font-mono-num rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-normal text-emerald-300">
                {state?.auditIntegrity?.valid
                  ? `SHA-256 Intact (${state.auditIntegrity.checkedCount})`
                  : "0 records"}
              </span>
            </button>

            <a
              href="/api/facilitator/audit/export"
              download="countersign-ccd-eu-ai-act-audit.json"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-zinc-100"
            >
              <Download className="size-3.5" />
              Export JSON
            </a>
          </div>

          {showLedger && (
            <div className="overflow-x-auto border-t border-zinc-800/80">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800/80 text-[11px] uppercase text-zinc-500">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">#</th>
                    <th className="px-4 py-2.5 font-medium">Action</th>
                    <th className="px-4 py-2.5 font-medium">Amount</th>
                    <th className="px-4 py-2.5 font-medium">Decision</th>
                    <th className="px-5 py-2.5 font-medium">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {!state?.auditEvents?.length ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-6 text-center text-zinc-500">
                        No audit entries yet.
                      </td>
                    </tr>
                  ) : (
                    [...state.auditEvents].reverse().map((evt) => (
                      <tr key={evt.eventId}>
                        <td className="font-mono-num px-5 py-2.5 text-zinc-500">{evt.seq}</td>
                        <td className="px-4 py-2.5 text-zinc-200">{evt.actionType}</td>
                        <td className="font-mono-num px-4 py-2.5 text-zinc-200">
                          {evt.amountMinor === "0" ? "—" : formatAmount(evt.amountMinor, evt.tokenId)}
                        </td>
                        <td className="px-4 py-2.5 font-mono-num text-[11px] text-zinc-300">
                          {evt.decision}
                        </td>
                        <td className="font-mono-num px-5 py-2.5">
                          {evt.explorerUrl ? (
                            <a
                              href={evt.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                            >
                              {evt.concordiumTxHash?.slice(0, 10)}...
                              <ArrowUpRight className="size-3" />
                            </a>
                          ) : evt.ihitlReceiptHash ? (
                            <span className="text-zinc-400">{evt.ihitlReceiptHash.slice(0, 10)}...</span>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
