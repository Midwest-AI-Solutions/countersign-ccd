import "dotenv/config";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { TrustedAgentRunner, type AgentTraceStep } from "./runner.js";

const PORT = Number(process.env.AGENT_PORT || 4022);
const FACILITATOR_URL = process.env.FACILITATOR_URL || "http://127.0.0.1:4020";
const MERCHANT_URL = process.env.MERCHANT_URL || "http://127.0.0.1:4021";

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const traceHistory: AgentTraceStep[] = [];
const sseClients = new Set<Response>();

function broadcastStep(step: AgentTraceStep) {
  traceHistory.push(step);
  if (traceHistory.length > 200) traceHistory.shift();
  const frame = `event: step\ndata: ${JSON.stringify(step)}\n\n`;
  for (const res of sseClients) {
    res.write(frame);
  }
}

const runner = new TrustedAgentRunner({
  facilitatorUrl: FACILITATOR_URL,
  merchantUrl: MERCHANT_URL,
  onStep: broadcastStep,
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "countersign-ccd-agent-harness", facilitatorUrl: FACILITATOR_URL, merchantUrl: MERCHANT_URL });
});

app.get("/trace", (_req, res) => {
  res.json({ steps: traceHistory });
});

app.post("/trace/clear", (_req, res) => {
  traceHistory.length = 0;
  res.json({ ok: true });
});

app.get("/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

app.post("/run/routine", async (req: Request, res: Response) => {
  try {
    const { useCodex = false } = (req.body || {}) as { useCodex?: boolean };
    const result = await runner.runRoutineSpend(useCodex);
    res.json(result);
  } catch (err) {
    res.status(502).json({ status: "FAILED", error: (err as Error).message });
  }
});

app.post("/run/high-stakes", async (req: Request, res: Response) => {
  try {
    const { useCodex = false } = (req.body || {}) as { useCodex?: boolean };
    const result = await runner.runHighStakesScenario(useCodex);
    res.json(result);
  } catch (err) {
    res.status(502).json({ status: "FAILED", error: (err as Error).message });
  }
});

app.post("/run/complete-ihitl", async (req: Request, res: Response) => {
  try {
    const { receiptHashHex, challengeId } = req.body as { receiptHashHex: string; challengeId?: string };
    const result = await runner.completeWithReceipt(receiptHashHex, challengeId);
    res.json(result);
  } catch (err) {
    res.status(502).json({ status: "FAILED", error: (err as Error).message });
  }
});

app.post("/run/toctou-attack", async (req: Request, res: Response) => {
  try {
    const { receiptHashHex } = req.body as { receiptHashHex: string };
    const result = await runner.runToctouTamperAttack(receiptHashHex);
    res.json(result);
  } catch (err) {
    res.status(502).json({ status: "FAILED", error: (err as Error).message });
  }
});

app.listen(PORT, () => {
  console.log(`[countersign-ccd/agent-harness] listening on http://localhost:${PORT}`);
});
