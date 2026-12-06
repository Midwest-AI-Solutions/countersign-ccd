"use client";

import { useCallback, useEffect, useState } from "react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import {
  CheckCircle2,
  Fingerprint,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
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

function formatVchf(minor: string, token = "VCHF"): string {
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
  const [deviceLabel, setDeviceLabel] = useState("Owner iPhone (Face ID)");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err" | "info"; text: string; explorerUrl?: string } | null>(null);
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
    const poll = setInterval(fetchState, 2000);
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
        body: JSON.stringify({ deviceLabel, origin }),
      });
      const optData = await optRes.json();
      if (!optRes.ok || !optData.ok) {
        throw new Error(optData.error || "Failed to start WebAuthn enrollment");
      }

      const regResponse = await startRegistration({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/facilitator/webauthn/register/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regId: optData.regId, response: regResponse }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || "Device registration verification failed");
      }

      setStatusMsg({
        type: "ok",
        text: `Hardware enclave paired (${verifyData.device.deviceLabel}). Ready for Face ID / Touch ID countersigning!`,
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
        throw new Error(optData.error || "Failed to build biometric challenge");
      }

      // Triggers genuine iPhone Face ID / Touch ID signing the SHA-256 canonical intent hash
      const authResponse = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch("/api/facilitator/webauthn/authenticate/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, response: authResponse, origin }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.ok) {
        throw new Error(verifyData.error || "Biometric countersignature rejected");
      }

      const receiptHashHex: string = verifyData.receipt.receiptHashHex;

      // Trigger agent settlement automatically if this was an x402 payment
      let explorerUrl: string | undefined;
      if (challenge.intent.action === "X402_VCHF_PAYMENT") {
        const settleRes = await fetch("/api/agent/run/complete-ihitl", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ receiptHashHex }),
        });
        const settleData = await settleRes.json().catch(() => ({}));
        if (!settleRes.ok || settleData.status === "FAILED" || settleData.status === "BLOCKED") {
          const lastStep = Array.isArray(settleData.steps) ? settleData.steps[settleData.steps.length - 1] : null;
          throw new Error(lastStep?.detail || settleData.error || "Face ID verified, but on-chain settlement failed");
        }
        explorerUrl = settleData.explorerUrl;
      }

      setStatusMsg({
        type: "ok",
        text: `Countersigned with Face ID (UV=1)! Receipt ${receiptHashHex.slice(0, 14)}... settled on Concordium Testnet.`,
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
        text: freezeAgent
          ? "Request rejected and AI agent wallet EMERGENCY FROZEN."
          : "Request rejected by human owner.",
      });
      await fetchState();
    } catch (err) {
      setStatusMsg({ type: "err", text: (err as Error).message });
    } finally {
      setBusyId(null);
    }
  }

  const pendingList = challenges.filter((c) => c.status === "PENDING");
  const recentList = challenges.filter((c) => c.status !== "PENDING").slice(0, 5);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 px-4 py-6 pb-16">
      {/* Header */}
      <header className="flex items-center justify-between rounded-2xl border border-slate-800 bg-[#11151e] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-white">Countersign Mobile</h1>
            <p className="text-xs text-slate-400">Isolated I-HITL Hardware Approver</p>
          </div>
        </div>
        <button
          onClick={fetchState}
          className="rounded-lg border border-slate-700 p-2 text-slate-300 active:scale-95"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </header>

      {/* Status Alert */}
      {statusMsg && (
        <div
          className={`rounded-xl border p-3.5 text-xs leading-relaxed ${
            statusMsg.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : statusMsg.type === "err"
                ? "border-red-500/40 bg-red-500/10 text-red-200"
                : "border-amber-500/40 bg-amber-500/10 text-amber-200"
          }`}
        >
          <p>{statusMsg.text}</p>
          {statusMsg.explorerUrl && (
            <a
              href={statusMsg.explorerUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block font-mono-num text-[11px] text-emerald-300 underline"
            >
              View Live Tx on CCDExplorer →
            </a>
          )}
        </div>
      )}

      {/* Step 1: Hardware Device Binding */}
      <section className="rounded-2xl border border-slate-800 bg-[#11151e] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-medium text-white">Hardware Enclave Binding</h2>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
              devices.length > 0
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {devices.length > 0 ? `${devices.length} Paired` : "Not Paired"}
          </span>
        </div>

        <p className="mt-2 text-xs text-slate-400">
          Binds this phone&apos;s non-exportable P-256 Secure Enclave key (Face ID / Touch ID,{" "}
          <code className="text-slate-200">UV=1</code>) to your Concordium CIS-8004 owner account.
        </p>

        {devices.length === 0 ? (
          <div className="mt-3 flex flex-col gap-2">
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-[#090b10] px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              placeholder="Device name (e.g. Owner iPhone 16)"
            />
            <button
              onClick={handleEnrollDevice}
              disabled={busyId === "enroll"}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition active:scale-[0.98] disabled:opacity-60"
            >
              <Fingerprint className="h-5 w-5" />
              {busyId === "enroll" ? "Prompting Face ID..." : "Pair This Phone (Face ID / Touch ID)"}
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {devices.map((d) => (
              <div
                key={d.credentialId}
                className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2"
              >
                <div>
                  <p className="text-xs font-medium text-emerald-200">{d.deviceLabel}</p>
                  <p className="font-mono-num text-[10px] text-slate-400">
                    Key: {d.credentialId.slice(0, 18)}... | SignCount: {d.counter}
                  </p>
                </div>
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              </div>
            ))}
            <button
              onClick={handleEnrollDevice}
              disabled={busyId === "enroll"}
              className="w-full rounded-lg border border-slate-700 py-2 text-xs text-slate-300 active:scale-[0.99]"
            >
              + Pair Another Device
            </button>
          </div>
        )}
      </section>

      {/* Step 2: Live Pending I-HITL Requests */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Pending Countersignatures ({pendingList.length})
          </h2>
          <span className="flex items-center gap-1.5 text-[11px] text-emerald-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Live Sync
          </span>
        </div>

        {pendingList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 bg-[#11151e]/60 p-6 text-center">
            <ShieldCheck className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-2 text-sm font-medium text-slate-300">No Pending Approvals</p>
            <p className="mt-1 text-xs text-slate-500">
              Trigger a 120.00 VCHF high-stakes request on the Operator Dashboard to receive a live
              hardware challenge here.
            </p>
          </div>
        ) : (
          pendingList.map((ch) => {
            const ttl = nowSec > 0 ? Math.max(0, ch.intent.expiresAt - nowSec) : 120;
            return (
              <div
                key={ch.challengeId}
                className="rounded-2xl border border-amber-500/40 bg-[#11151e] p-4 shadow-lg shadow-amber-950/20"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {ch.intent.action === "CAP_RAISE" ? "CAP ESCALATION" : "OVER-CAP VCHF PAYMENT"}
                  </span>
                  <span className="font-mono-num text-xs text-amber-300">{ttl}s left</span>
                </div>

                <div className="mt-4 rounded-xl border border-slate-800 bg-[#090b10] p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">
                    Exact On-Chain Amount
                  </p>
                  <p className="font-mono-num mt-1 text-3xl font-bold tracking-tight text-white">
                    {formatVchf(ch.intent.amountMinor, ch.intent.tokenId)}
                  </p>
                  <p className="mt-1 text-xs text-slate-300">{ch.intent.resourceDescription}</p>
                </div>

                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Agent DID</dt>
                    <dd className="font-mono-num truncate text-slate-200">{ch.intent.agentDid}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Recipient</dt>
                    <dd className="font-mono-num truncate text-slate-200">
                      {ch.intent.recipientAccount.slice(0, 14)}...{ch.intent.recipientAccount.slice(-6)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-slate-500">Intent SHA-256</dt>
                    <dd className="font-mono-num text-emerald-300">{ch.intentHashHex.slice(0, 16)}...</dd>
                  </div>
                </dl>

                <p className="mt-3 rounded-lg bg-slate-900/90 px-2.5 py-2 text-[11px] text-slate-400">
                  Fields parsed directly from Concordium transaction bytes by the Facilitator — immune
                  to agent prompt injection or TOCTOU tampering.
                </p>

                <div className="mt-4 flex flex-col gap-2">
                  <button
                    onClick={() => handleApproveWithFaceId(ch)}
                    disabled={busyId === ch.challengeId || devices.length === 0}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3.5 text-sm font-semibold text-slate-950 transition active:scale-[0.98] disabled:opacity-50"
                  >
                    <Fingerprint className="h-5 w-5" />
                    {busyId === ch.challengeId
                      ? "Verifying Biometric Signature..."
                      : devices.length === 0
                        ? "Pair Phone First Above"
                        : "Approve with Face ID / Touch ID"}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleReject(ch.challengeId, false)}
                      disabled={busyId === ch.challengeId}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-xs font-medium text-slate-300 active:scale-[0.98]"
                    >
                      <XCircle className="h-4 w-4" />
                      Reject
                    </button>
                    <button
                      onClick={() => handleReject(ch.challengeId, true)}
                      disabled={busyId === ch.challengeId}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-3 py-2.5 text-xs font-semibold text-red-300 active:scale-[0.98]"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      Reject &amp; Freeze
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Recent Decisions */}
      {recentList.length > 0 && (
        <section className="space-y-2 pt-2">
          <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Recent Mobile Decisions
          </h2>
          {recentList.map((ch) => (
            <div
              key={ch.challengeId}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#11151e]/70 px-3.5 py-2.5 text-xs"
            >
              <div>
                <p className="font-mono-num font-medium text-slate-200">
                  {formatVchf(ch.intent.amountMinor, ch.intent.tokenId)}
                </p>
                <p className="text-[11px] text-slate-500">{ch.intent.action}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  ch.status === "APPROVED"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-red-500/15 text-red-300"
                }`}
              >
                {ch.status === "APPROVED" ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                {ch.status}
              </span>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
