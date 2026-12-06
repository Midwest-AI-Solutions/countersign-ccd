import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  computeAuditEventHash,
  GENESIS_AUDIT_HASH,
  verifyAuditChain,
  type AgentPolicy,
  type EuAiActAuditEvent,
  type UnsignedAuditEvent,
} from "@countersign-ccd/shared";

export interface StoredWebAuthnDevice {
  credentialId: string;
  publicKeyBase64: string;
  counter: number;
  ownerAccount: string;
  deviceLabel: string;
  transports: string[];
  createdAt: string;
}

export class AuditAndStateStore {
  private readonly db: DatabaseSync;

  constructor(dbPath = ":memory:") {
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        event_id TEXT NOT NULL UNIQUE,
        payload_json TEXT NOT NULL,
        event_hash TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webauthn_devices (
        credential_id TEXT PRIMARY KEY,
        public_key_b64 TEXT NOT NULL,
        counter INTEGER NOT NULL,
        owner_account TEXT NOT NULL,
        device_label TEXT NOT NULL,
        transports_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS kv_state (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );
    `);
  }

  savePolicy(policy: AgentPolicy): void {
    const stmt = this.db.prepare(
      `INSERT INTO kv_state (key, value_json) VALUES ('policy', ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
    );
    stmt.run(JSON.stringify(policy));
  }

  loadPolicy(): AgentPolicy | null {
    const row = this.db
      .prepare(`SELECT value_json FROM kv_state WHERE key = 'policy'`)
      .get() as { value_json: string } | undefined;
    return row ? (JSON.parse(row.value_json) as AgentPolicy) : null;
  }

  saveDevice(device: StoredWebAuthnDevice): void {
    this.db
      .prepare(
        `INSERT INTO webauthn_devices
         (credential_id, public_key_b64, counter, owner_account, device_label, transports_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(credential_id) DO UPDATE SET
           public_key_b64 = excluded.public_key_b64,
           counter = excluded.counter,
           device_label = excluded.device_label,
           transports_json = excluded.transports_json`
      )
      .run(
        device.credentialId,
        device.publicKeyBase64,
        device.counter,
        device.ownerAccount,
        device.deviceLabel,
        JSON.stringify(device.transports),
        device.createdAt
      );
  }

  updateDeviceCounter(credentialId: string, newCounter: number): void {
    this.db
      .prepare(`UPDATE webauthn_devices SET counter = ? WHERE credential_id = ?`)
      .run(newCounter, credentialId);
  }

  getDevice(credentialId: string): StoredWebAuthnDevice | null {
    const row = this.db
      .prepare(`SELECT * FROM webauthn_devices WHERE credential_id = ?`)
      .get(credentialId) as
      | {
          credential_id: string;
          public_key_b64: string;
          counter: number;
          owner_account: string;
          device_label: string;
          transports_json: string;
          created_at: string;
        }
      | undefined;
    if (!row) return null;
    return {
      credentialId: row.credential_id,
      publicKeyBase64: row.public_key_b64,
      counter: row.counter,
      ownerAccount: row.owner_account,
      deviceLabel: row.device_label,
      transports: JSON.parse(row.transports_json) as string[],
      createdAt: row.created_at,
    };
  }

  listDevices(): StoredWebAuthnDevice[] {
    const rows = this.db
      .prepare(`SELECT * FROM webauthn_devices ORDER BY created_at DESC`)
      .all() as Array<{
      credential_id: string;
      public_key_b64: string;
      counter: number;
      owner_account: string;
      device_label: string;
      transports_json: string;
      created_at: string;
    }>;
    return rows.map((row) => ({
      credentialId: row.credential_id,
      publicKeyBase64: row.public_key_b64,
      counter: row.counter,
      ownerAccount: row.owner_account,
      deviceLabel: row.device_label,
      transports: JSON.parse(row.transports_json) as string[],
      createdAt: row.created_at,
    }));
  }

  appendAuditEvent(
    input: Omit<UnsignedAuditEvent, "seq" | "eventId" | "timestamp" | "framework" | "prevEventHash">
  ): EuAiActAuditEvent {
    const lastRow = this.db
      .prepare(`SELECT seq, event_hash FROM audit_events ORDER BY seq DESC LIMIT 1`)
      .get() as { seq: number; event_hash: string } | undefined;

    const seq = (lastRow?.seq ?? 0) + 1;
    const prevEventHash = lastRow?.event_hash ?? GENESIS_AUDIT_HASH;
    const unsigned: UnsignedAuditEvent = {
      ...input,
      seq,
      eventId: `evt_${randomUUID().slice(0, 12)}`,
      timestamp: new Date().toISOString(),
      framework: "EU_AI_ACT_ART12_ART14",
      prevEventHash,
    };
    const eventHash = computeAuditEventHash(unsigned);
    const fullEvent: EuAiActAuditEvent = { ...unsigned, eventHash };

    this.db
      .prepare(`INSERT INTO audit_events (seq, event_id, payload_json, event_hash) VALUES (?, ?, ?, ?)`)
      .run(seq, fullEvent.eventId, JSON.stringify(fullEvent), eventHash);

    return fullEvent;
  }

  listAuditEvents(limit = 200): EuAiActAuditEvent[] {
    const rows = this.db
      .prepare(`SELECT payload_json FROM audit_events ORDER BY seq ASC LIMIT ?`)
      .all(limit) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as EuAiActAuditEvent);
  }

  verifyAuditIntegrity() {
    const events = this.listAuditEvents(10_000);
    return verifyAuditChain(events);
  }

  close(): void {
    this.db.close();
  }
}
