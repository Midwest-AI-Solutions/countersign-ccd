"use client";

import { useCallback, useEffect, useState } from "react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import {
  ArrowUpRight,
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";

interface PendingChallenge {
  challengeId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  intentHashHex: string;
  createdAt: string;
  intent: {
    action: "X402_VCHF_PAYMENT" | "CAP_RAISE";
    agentDid: string;
    senderAccount: string;
    recipientAccount: string;
    tokenId: string;
    amountMinor: string;
    resourceDescription: string;
    txPayloadHash: string;
    expiresAt: number;
  };
  receipt?: {
    receiptHashHex: string;
    memo: string;
    approvedAt: string;
  };
}

interface EnrolledDevice {
  credentialId: string;
  deviceLabel: string;
  counter: number;
  createdAt: string;
}

function formatAmount(minor: string, token = "EUDemo"): string {
  try {
    const val = BigInt(minor);
    const whole = val / 1_000_000n;
    const frac = (val % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
    return `${whole.toString()}.${frac} ${token}`;
  } catch {
    return `${minor} ${token}`;
  }
}

export default function MobileApproverPage() {
  const [devices, setDevices] = useState<EnrolledDevice[]>([]);
  const [challenges, setChallenges] = useState<PendingChallenge[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: "ok" | "err" | "info";
    text: string;
    explorerUrl?: string;
  } | null>(null);
  const [nowSec, setNowSec] = useState(0);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch("/api/facilitator/state", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setDevices(data.devices || []);
      setChallenges(data.pendingChallenges || []);
    } catch {
      // ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    setNowSec(Math.floor(Date.now() / 1000));
    fetchState();
    const poll = setInterval(fetchState, 1500);
    const clock = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [fetchState]);

  async function handleEnrollDevice() {
    setBusyId("enroll");
    setStatusMsg(null);
    try {
      const origin = window.location.origin;
      const optRes = await fetch("/api/facilitator/webauthn/register/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceLabel: "Owner iPhone (Face ID)", origin }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        throw new Error(optData.error || "Could not start Face ID pairing");
      }

      const regResponse = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/facilitator/webauthn/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regId: optData.regId, response: regResponse }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || "Face ID verification failed");
      }

      setStatusMsg({
        type: "ok",
        text: "Face ID paired. Leave this tab open — approvals appear here automatically.",
      });
      await fetchState();
    } catch (err) {
      setStatusMsg({ type: "err", text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleApproveWithFaceId(challenge: PendingChallenge) {
    setBusyId(challenge.challengeId);
    setStatusMsg(null);
    try {
      const origin = window.location.origin;
      const optRes = await fetch("/api/facilitator/webauthn/authenticate/options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, origin }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        throw new Error(optData.error || "Could not prepare Face ID challenge");
      }

      const authResponse = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/facilitator/webauthn/authenticate/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, response: authResponse, origin }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || "Biometric signature rejected");
      }

      const receiptHashHex: string = verifyData.receipt.receiptHashHex;

      let explorerUrl: string | undefined;
      if (challenge.intent.action === "X402_VCHF_PAYMENT") {
        setStatusMsg({
          type: "info",
          text: "Face ID verified — settling sponsored transaction on Concordium Testnet...",
        });
        const settleRes = await fetch("/api/agent/run/complete-ihitl", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ receiptHashHex, challengeId: challenge.challengeId }),
        });
        const settleData = await settleRes.json().catch(() => ({}));
        if (!settleRes.ok || settleData.status === "FAILED" || settleData.status === "BLOCKED") {
          const lastStep = Array.isArray(settleData.steps)
            ? settleData.steps[settleData.steps.length - 1]
            : null;
          throw new Error(lastStep?.detail || settleData.error || "On-chain settlement failed");
        }
        explorerUrl = settleData.explorerUrl;
      }

      setStatusMsg({
        type: "ok",
        text: `Approved with Face ID and finalized on Concordium Testnet.`,
        explorerUrl,
      });
      await fetchState();
    } catch (err) {
      setStatusMsg({ type: "err", text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(challengeId: string, freezeAgent: boolean) {
    setBusyId(challengeId);
    setStatusMsg(null);
    try {
      await fetch(`/api/facilitator/ihitl/challenges/${challengeId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ freezeAgent }),
      });
      setStatusMsg({
        type: "info",
        text: freezeAgent ? "Rejected and agent wallet frozen." : "Payment rejected.",
      });
      await fetchState();
    } catch (err) {
      setStatusMsg({ type: "err", text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  const isPaired = devices.length > 0;
  const activeChallenge = challenges.find((c) => c.status === "PENDING") || null;
  const recentList = challenges.filter((c) => c.status !== "PENDING").slice(0, 3);

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-between gap-6 px-5 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
      <div className="space-y-5">
        {/* Clean Minimal Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Fingerprint className="size-4" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-zinc-50">Countersign Mobile</h1>
              <p className="text-[11px] text-zinc-400">
                {isPaired ? "Face ID Enclave Bound" : "Hardware Approver"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={fetchState}
            aria-label="Refresh status"
            className="flex size-8 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 active:scale-95"
          >
            <RefreshCw className="size-3.5" />
          </button>
        </header>

        {/* Inline Status Feedback */}
        {statusMsg && (
          <div
            className={`rounded-2xl border p-4 text-xs leading-relaxed ${
              statusMsg.type === "ok"
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : statusMsg.type === "err"
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-200"
            }`}
          >
            <p>{statusMsg.text}</p>
            {statusMsg.explorerUrl && (
              <a
                href={statusMsg.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center gap-1 font-mono-num text-xs font-medium text-emerald-300 underline"
              >
                View Tx on CCDExplorer
                <ArrowUpRight className="size-3.5" />
              </a>
            )}
          </div>
        )}

        {/* Primary Screen State */}
        {!isPaired ? (
          <section className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-6 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
              <Fingerprint className="size-6" strokeWidth={1.75} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-zinc-50">Pair This iPhone</h2>
            <p className="mt-1.5 text-pretty text-xs leading-relaxed text-zinc-400">
              Bind your iPhone&apos;s hardware Face ID key so over-cap AI agent payments require your physical biometric signature.
            </p>
            <button
              type="button"
              onClick={handleEnrollDevice}
              disabled={busyId === "enroll"}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-zinc-950 transition active:scale-[0.98] disabled:opacity-50"
            >
              <Fingerprint className="size-5" />
              {busyId === "enroll" ? "Confirming Face ID..." : "Pair with Face ID"}
            </button>
          </section>
        ) : activeChallenge ? (
          <section className="rounded-2xl border border-amber-500/45 bg-[#111113] p-5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                <ShieldAlert className="size-4" />
                Over-Cap Payment Request
              </span>
              <span className="font-mono-num text-amber-400">
                {nowSec > 0 ? `${Math.max(0, activeChallenge.intent.expiresAt - nowSec)}s` : "300s"}
              </span>
            </div>

            <div className="mt-4 border-y border-zinc-800/80 py-4">
              <p className="text-[11px] uppercase text-zinc-500">Exact Concordium Transfer</p>
              <p className="font-mono-num mt-1 text-3xl font-semibold text-white">
                {formatAmount(activeChallenge.intent.amountMinor, activeChallenge.intent.tokenId)}
              </p>
              <p className="mt-1 text-xs text-zinc-400">{activeChallenge.intent.resourceDescription}</p>
            </div>

            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Recipient</dt>
                <dd className="font-mono-num text-zinc-200">
                  {activeChallenge.intent.recipientAccount.slice(0, 12)}...
                  {activeChallenge.intent.recipientAccount.slice(-6)}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-zinc-500">Intent Hash</dt>
                <dd className="font-mono-num text-emerald-300">
                  {activeChallenge.intentHashHex.slice(0, 16)}...
                </dd>
              </div>
            </dl>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => handleApproveWithFaceId(activeChallenge)}
                disabled={busyId === activeChallenge.challengeId}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-zinc-950 transition active:scale-[0.98] disabled:opacity-50"
              >
                <Fingerprint className="size-5" />
                {busyId === activeChallenge.challengeId
                  ? "Settling on Concordium..."
                  : "Approve with Face ID"}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleReject(activeChallenge.challengeId, false)}
                  disabled={busyId === activeChallenge.challengeId}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 py-2.5 text-xs font-medium text-zinc-300 active:scale-[0.98]"
                >
                  <XCircle className="size-3.5" />
                  Reject
                </button>
                <button
                  type="button"
                  onClick={() => handleReject(activeChallenge.challengeId, true)}
                  disabled={busyId === activeChallenge.challengeId}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-medium text-rose-300 active:scale-[0.98]"
                >
                  <ShieldAlert className="size-3.5" />
                  Freeze Agent
                </button>
              </div>
            </div>
          </section>
        ) : (
          <section className="rounded-2xl border border-zinc-800/80 bg-[#111113] p-8 text-center">
            <ShieldCheck className="mx-auto size-8 text-emerald-400" strokeWidth={1.5} />
            <h2 className="mt-3 text-sm font-semibold text-zinc-100">Standing By</h2>
            <p className="mt-1 text-pretty text-xs text-zinc-400">
              Click <strong className="text-zinc-200">Send 120</strong> on your Mac dashboard. Your Face ID prompt will appear here automatically.
            </p>
          </section>
        )}

        {/* Recent Decisions (Compact) */}
        {recentList.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-[11px] font-semibold uppercase text-zinc-500">Recent</h2>
            <ul className="divide-y divide-zinc-800/70 rounded-2xl border border-zinc-800/80 bg-[#111113]">
              {recentList.map((ch) => (
                <li key={ch.challengeId} className="flex items-center justify-between px-4 py-3 text-xs">
                  <span className="font-mono-num text-zinc-200">
                    {formatAmount(ch.intent.amountMinor, ch.intent.tokenId)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                      ch.status === "APPROVED" ? "text-emerald-400" : "text-zinc-500"
                    }`}
                  >
                    {ch.status === "APPROVED" && <CheckCircle2 className="size-3.5" />}
                    {ch.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* Subtle Footer */}
      {isPaired && (
        <footer className="flex items-center justify-between border-t border-zinc-800/70 pt-3 text-[11px] text-zinc-500">
          <span>{devices[0]?.deviceLabel}</span>
          <button
            type="button"
            onClick={handleEnrollDevice}
            disabled={busyId === "enroll"}
            className="text-zinc-400 hover:text-zinc-200"
          >
            + Pair another
          </button>
        </footer>
      )}
    </main>
  );
}
