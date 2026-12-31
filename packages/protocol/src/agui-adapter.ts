import type { AgentEvent, RunErrorCode, RunStatus } from "./events.js";

/**
 * Minimal AG-UI 1.0 event shapes consumed by the adapter.
 * These mirror the public schema names without pulling the full AG-UI SDK.
 *
 * @see https://docs.ag-ui.com/spec/1.0/schema
 */
export type AguiEventType =
  | "STATE_DELTA"
  | "STATE_SNAPSHOT"
  | "ACTIVITY_SNAPSHOT"
  | "ACTIVITY_DELTA"
  | "RUN_ERROR"
  | "RUN_FINISHED"
  | "RUN_STARTED"
  | string;

export interface AguiBaseEvent {
  type: AguiEventType;
  timestamp?: number;
  metadata?: Record<string, unknown>;
  rawEvent?: unknown;
}

export interface AguiStateDeltaEvent extends AguiBaseEvent {
  type: "STATE_DELTA";
  delta: unknown;
}

export interface AguiStateSnapshotEvent extends AguiBaseEvent {
  type: "STATE_SNAPSHOT";
  snapshot: Record<string, unknown>;
}

export interface AguiActivitySnapshotEvent extends AguiBaseEvent {
  type: "ACTIVITY_SNAPSHOT";
  messageId: string;
  activityType: string;
  content: Record<string, unknown>;
  replace?: boolean;
}

export interface AguiActivityDeltaEvent extends AguiBaseEvent {
  type: "ACTIVITY_DELTA";
  messageId: string;
  activityType?: string;
  patch: unknown;
}

export interface AguiRunErrorEvent extends AguiBaseEvent {
  type: "RUN_ERROR";
  message: string;
  code?: string;
}

/**
 * Interrupt carried inside RUN_FINISHED outcome (AG-UI 1.0 interrupt-resume).
 * Mapped to `tool.approval_required` when reason/toolCallId indicates approval.
 */
export interface AguiInterrupt {
  id: string;
  reason: string;
  message?: string;
  toolCallId?: string;
  responseSchema?: unknown;
  expiresAt?: string | number;
  metadata?: Record<string, unknown>;
}

export interface AguiRunFinishedEvent extends AguiBaseEvent {
  type: "RUN_FINISHED";
  outcome:
    | { type: "success"; pendingToolCallIds?: string[] }
    | { type: "interrupt"; interrupts: AguiInterrupt[] }
    | { type: "cancelled" }
    | { type: string; [key: string]: unknown };
}

export type AguiEvent =
  | AguiStateDeltaEvent
  | AguiStateSnapshotEvent
  | AguiActivitySnapshotEvent
  | AguiActivityDeltaEvent
  | AguiRunErrorEvent
  | AguiRunFinishedEvent
  | AguiBaseEvent;

export interface AguiAdapterContext {
  /** Default UI surface for state/activity patches. */
  surfaceId?: string;
  /** Default component name for state patches. */
  stateComponent?: string;
  /** Map AG-UI interrupt reason → riskLevel. */
  riskLevelForInterrupt?: (
    interrupt: AguiInterrupt,
  ) => "low" | "medium" | "high";
  /** Optional checkpoint status when mapping RUN_FINISHED success. */
  completedStatus?: Extract<RunStatus, "completed" | "aborted">;
}

const DEFAULT_SURFACE = "default";
const DEFAULT_STATE_COMPONENT = "agent-state";

function mapRunErrorCode(code: string | undefined): RunErrorCode {
  if (!code) {
    return "MODEL_ERROR";
  }
  const normalized = code.toUpperCase().replace(/[\s-]+/g, "_");
  if (
    normalized === "MODEL_ERROR" ||
    normalized === "TOOL_TIMEOUT" ||
    normalized === "SCHEMA_INVALID" ||
    normalized === "ABORTED"
  ) {
    return normalized;
  }
  if (normalized.includes("TIMEOUT")) {
    return "TOOL_TIMEOUT";
  }
  if (normalized.includes("ABORT") || normalized.includes("CANCEL")) {
    return "ABORTED";
  }
  if (normalized.includes("SCHEMA") || normalized.includes("VALIDATION")) {
    return "SCHEMA_INVALID";
  }
  return "MODEL_ERROR";
}

function parseExpiresAt(value: string | number | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? undefined : ms;
}

function defaultRiskLevel(interrupt: AguiInterrupt): "low" | "medium" | "high" {
  const reason = interrupt.reason.toLowerCase();
  if (
    reason.includes("destructive") ||
    reason.includes("delete") ||
    reason.includes("payment") ||
    reason.includes("high")
  ) {
    return "high";
  }
  if (reason.includes("write") || reason.includes("medium")) {
    return "medium";
  }
  return "low";
}

function asRecord(value: unknown): Record<string, unknown> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return { value };
}

/**
 * Translate a single AG-UI 1.0 event into zero or more durable-agui AgentEvents.
 * Unknown event types yield an empty array (non-fatal passthrough).
 */
export function mapAguiEventToAgentEvents(
  event: AguiEvent,
  context: AguiAdapterContext = {},
): AgentEvent[] {
  const surfaceId = context.surfaceId ?? DEFAULT_SURFACE;
  const stateComponent = context.stateComponent ?? DEFAULT_STATE_COMPONENT;
  const riskLevelForInterrupt =
    context.riskLevelForInterrupt ?? defaultRiskLevel;

  switch (event.type) {
    case "STATE_DELTA": {
      const deltaEvent = event as AguiStateDeltaEvent;
      return [
        {
          type: "ui.patch",
          surfaceId,
          component: stateComponent,
          patchMode: "delta",
          payload: asRecord(deltaEvent.delta),
        },
      ];
    }
    case "STATE_SNAPSHOT": {
      const snapshotEvent = event as AguiStateSnapshotEvent;
      return [
        {
          type: "ui.patch",
          surfaceId,
          component: stateComponent,
          patchMode: "snapshot",
          payload: snapshotEvent.snapshot,
        },
      ];
    }
    case "ACTIVITY_SNAPSHOT": {
      const activity = event as AguiActivitySnapshotEvent;
      return [
        {
          type: "ui.patch",
          surfaceId,
          component: activity.activityType,
          patchMode: "snapshot",
          payload: {
            messageId: activity.messageId,
            ...activity.content,
          },
        },
      ];
    }
    case "ACTIVITY_DELTA": {
      const activity = event as AguiActivityDeltaEvent;
      return [
        {
          type: "ui.patch",
          surfaceId,
          component: activity.activityType ?? "activity",
          patchMode: "delta",
          payload: {
            messageId: activity.messageId,
            patch: activity.patch,
          },
        },
      ];
    }
    case "RUN_ERROR": {
      const errorEvent = event as AguiRunErrorEvent;
      const code = mapRunErrorCode(errorEvent.code);
      return [
        {
          type: "run.error",
          code,
          message: errorEvent.message,
          recoverable: code !== "ABORTED",
        },
      ];
    }
    case "RUN_FINISHED": {
      const finished = event as AguiRunFinishedEvent;
      if (finished.outcome?.type === "interrupt") {
        const interrupts = (
          finished.outcome as { type: "interrupt"; interrupts: AguiInterrupt[] }
        ).interrupts;
        return interrupts.map((interrupt): AgentEvent => {
          const argsFromSchema = asRecord(interrupt.responseSchema ?? {});
          const toolName =
            typeof interrupt.metadata?.["toolName"] === "string"
              ? (interrupt.metadata["toolName"] as string)
              : interrupt.reason || "approval";
          const expiresAt = parseExpiresAt(interrupt.expiresAt);
          return {
            type: "tool.approval_required",
            stepId: interrupt.toolCallId ?? interrupt.id,
            toolName,
            args: {
              ...argsFromSchema,
              ...(interrupt.message ? { prompt: interrupt.message } : {}),
              interruptId: interrupt.id,
              reason: interrupt.reason,
            },
            riskLevel: riskLevelForInterrupt(interrupt),
            ...(expiresAt !== undefined ? { expiresAt } : {}),
          };
        });
      }
      if (finished.outcome?.type === "cancelled") {
        return [
          {
            type: "run.error",
            code: "ABORTED",
            message: "Run cancelled",
            recoverable: false,
          },
        ];
      }
      return [
        {
          type: "run.checkpoint",
          status: context.completedStatus ?? "completed",
          uiStateSnapshot: {},
        },
      ];
    }
    default:
      return [];
  }
}

/**
 * Convenience: map a sequence of AG-UI events into a flat AgentEvent list.
 */
export function mapAguiStreamToAgentEvents(
  events: AguiEvent[],
  context: AguiAdapterContext = {},
): AgentEvent[] {
  return events.flatMap((event) => mapAguiEventToAgentEvents(event, context));
}
