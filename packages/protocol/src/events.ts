import { z } from "zod";

/** Protocol schema version carried on every envelope. */
export const SCHEMA_VERSION = "0.1" as const;
export type SchemaVersion = typeof SCHEMA_VERSION;

/**
 * Lifecycle status of a durable run.
 * Transitions are guarded by {@link isValidRunTransition}.
 */
export const RUN_STATUSES = [
  "idle",
  "streaming",
  "suspended_approval",
  "completed",
  "aborted",
  "failed",
] as const;

export type RunStatus = (typeof RUN_STATUSES)[number];

export const RunStatusSchema = z.enum(RUN_STATUSES);

/** Open-Core usage accounting (optional on envelopes). */
export const UsageMetaSchema = z
  .object({
    inputTokens: z.number().nonnegative().optional(),
    outputTokens: z.number().nonnegative().optional(),
    costUsd: z.number().nonnegative().optional(),
  })
  .strict();

export type UsageMeta = z.infer<typeof UsageMetaSchema>;

/**
 * Open-Core metadata slot. Tenant / policy / usage live here so the
 * open protocol stays storage-agnostic while commercial extensions can
 * attach without forking event shapes.
 */
export const OpenCoreMetaSchema = z
  .object({
    tenantId: z.string().min(1).optional(),
    approvalPolicyId: z.string().min(1).optional(),
    usage: UsageMetaSchema.optional(),
  })
  .strict();

export type OpenCoreMeta = z.infer<typeof OpenCoreMetaSchema>;

const RecordUnknownSchema = z.record(z.unknown());

/** UI surface patch — delta or full snapshot for a named component. */
export const UiPatchEventSchema = z
  .object({
    type: z.literal("ui.patch"),
    surfaceId: z.string().min(1),
    component: z.string().min(1),
    patchMode: z.enum(["delta", "snapshot"]),
    payload: z.union([z.string(), RecordUnknownSchema]),
  })
  .strict();

export type UiPatchEvent = z.infer<typeof UiPatchEventSchema>;

/** Human-in-the-loop gate before a tool executes. */
export const ToolApprovalRequiredEventSchema = z
  .object({
    type: z.literal("tool.approval_required"),
    stepId: z.string().min(1),
    toolName: z.string().min(1),
    args: RecordUnknownSchema,
    riskLevel: z.enum(["low", "medium", "high"]),
    expiresAt: z.number().int().nonnegative().optional(),
  })
  .strict();

export type ToolApprovalRequiredEvent = z.infer<
  typeof ToolApprovalRequiredEventSchema
>;

/**
 * Resolution of a prior approval gate.
 * `idempotencyKey` MUST be unique per decision write so duplicate
 * client retries do not double-apply.
 */
export const ToolApprovalResolvedEventSchema = z
  .object({
    type: z.literal("tool.approval_resolved"),
    stepId: z.string().min(1),
    idempotencyKey: z.string().min(1),
    decision: z.enum(["approve", "reject", "edit"]),
    editedArgs: RecordUnknownSchema.optional(),
    reviewer: z.string().min(1).optional(),
  })
  .strict();

export type ToolApprovalResolvedEvent = z.infer<
  typeof ToolApprovalResolvedEventSchema
>;

/** Durable checkpoint for reconnect / resume. */
export const RunCheckpointEventSchema = z
  .object({
    type: z.literal("run.checkpoint"),
    status: RunStatusSchema,
    lastCompletedStepId: z.string().min(1).optional(),
    uiStateSnapshot: RecordUnknownSchema,
  })
  .strict();

export type RunCheckpointEvent = z.infer<typeof RunCheckpointEventSchema>;

export const RUN_ERROR_CODES = [
  "MODEL_ERROR",
  "TOOL_TIMEOUT",
  "SCHEMA_INVALID",
  "ABORTED",
] as const;

export type RunErrorCode = (typeof RUN_ERROR_CODES)[number];

export const RunErrorEventSchema = z
  .object({
    type: z.literal("run.error"),
    code: z.enum(RUN_ERROR_CODES),
    message: z.string().min(1),
    recoverable: z.boolean(),
  })
  .strict();

export type RunErrorEvent = z.infer<typeof RunErrorEventSchema>;

export const AgentEventSchema = z.discriminatedUnion("type", [
  UiPatchEventSchema,
  ToolApprovalRequiredEventSchema,
  ToolApprovalResolvedEventSchema,
  RunCheckpointEventSchema,
  RunErrorEventSchema,
]);

export type AgentEvent = z.infer<typeof AgentEventSchema>;

/**
 * Wire envelope wrapping every durable-agui event.
 * `seq` is a monotonically increasing non-negative integer used as
 * Last-Event-ID for SSE / reconnect replay.
 */
export const EventEnvelopeSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    runId: z.string().min(1),
    threadId: z.string().min(1),
    seq: z.number().int().nonnegative(),
    timestamp: z.number().int(),
    meta: OpenCoreMetaSchema.optional(),
    event: AgentEventSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.event.type === "tool.approval_resolved" &&
      value.event.decision === "edit" &&
      value.event.editedArgs === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'decision "edit" requires editedArgs',
        path: ["event", "editedArgs"],
      });
    }
  });

export type EventEnvelope<T extends AgentEvent = AgentEvent> = {
  schemaVersion: SchemaVersion;
  runId: string;
  threadId: string;
  seq: number;
  timestamp: number;
  meta?: OpenCoreMeta;
  event: T;
};

/** Parse an unknown payload into a typed envelope; throws on failure. */
export function parseEventEnvelope(input: unknown): EventEnvelope {
  return EventEnvelopeSchema.parse(input) as EventEnvelope;
}

/** Safe parse returning success / error without throwing. */
export function safeParseEventEnvelope(
  input: unknown,
):
  | { success: true; data: EventEnvelope }
  | { success: false; error: z.ZodError } {
  const result = EventEnvelopeSchema.safeParse(input);
  if (result.success) {
    return { success: true, data: result.data as EventEnvelope };
  }
  return { success: false, error: result.error };
}

/**
 * Allowed RunStatus transitions (RFC v0.1).
 *
 * - idle → streaming | aborted
 * - streaming → suspended_approval | completed | aborted | failed
 * - suspended_approval → streaming | aborted | failed
 * - completed / aborted / failed are terminal
 */
const ALLOWED_TRANSITIONS: Readonly<
  Record<RunStatus, ReadonlySet<RunStatus>>
> = {
  idle: new Set(["streaming", "aborted"]),
  streaming: new Set([
    "suspended_approval",
    "completed",
    "aborted",
    "failed",
  ]),
  suspended_approval: new Set(["streaming", "aborted", "failed"]),
  completed: new Set(),
  aborted: new Set(),
  failed: new Set(),
};

/**
 * Returns true iff `from → to` is a legal lifecycle transition.
 * Same-status self-transitions are rejected (checkpoints may repeat
 * status in the event payload, but the run state machine does not
 * "re-enter" the same status).
 */
export function isValidRunTransition(from: RunStatus, to: RunStatus): boolean {
  if (from === to) {
    return false;
  }
  return ALLOWED_TRANSITIONS[from].has(to);
}
