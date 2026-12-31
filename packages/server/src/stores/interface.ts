import type {
  EventEnvelope,
  RunCheckpointEvent,
  ToolApprovalResolvedEvent,
} from "@durable-agui/protocol";

/**
 * Open-Core storage boundary (Week 1).
 *
 * Implementations (in-memory, SQLite, Postgres, …) plug in behind this
 * interface so the protocol and React client stay storage-agnostic.
 * Commercial tenants may swap stores without forking event shapes.
 */
export interface EventStore {
  /**
   * Append a validated envelope. Implementations MUST reject duplicate
   * `(runId, seq)` pairs and preserve monotonic seq ordering per run.
   */
  append(envelope: EventEnvelope): Promise<void>;

  /**
   * Replay events for `runId` with `seq > fromSeq` (exclusive), ordered
   * ascending — the server-side half of Last-Event-ID resumption.
   */
  readFromSeq(runId: string, fromSeq: number): Promise<EventEnvelope[]>;

  /**
   * Return the latest `run.checkpoint` envelope for the run, if any.
   */
  getLatestCheckpoint(
    runId: string,
  ): Promise<EventEnvelope<RunCheckpointEvent> | null>;

  /**
   * Persist an approval decision idempotently.
   * Replays with the same `idempotencyKey` MUST NOT create a second
   * decision row; return the stored decision either way.
   */
  recordApprovalDecision(
    runId: string,
    decision: ToolApprovalResolvedEvent,
  ): Promise<ToolApprovalResolvedEvent>;
}
