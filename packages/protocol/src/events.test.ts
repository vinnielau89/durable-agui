import { describe, expect, it } from "vitest";
import {
  EventEnvelopeSchema,
  isValidRunTransition,
  parseEventEnvelope,
  RUN_STATUSES,
  safeParseEventEnvelope,
  SCHEMA_VERSION,
  type AgentEvent,
  type EventEnvelope,
  type RunStatus,
} from "./events.js";

function envelope(
  event: AgentEvent,
  overrides: Partial<EventEnvelope> = {},
): EventEnvelope {
  return {
    schemaVersion: SCHEMA_VERSION,
    runId: "run_1",
    threadId: "thread_1",
    seq: 0,
    timestamp: 1_700_000_000_000,
    event,
    ...overrides,
  };
}

describe("EventEnvelope & AgentEvent schemas", () => {
  it("accepts ui.patch with delta string payload", () => {
    const data = envelope({
      type: "ui.patch",
      surfaceId: "main",
      component: "ChatStream",
      patchMode: "delta",
      payload: '{"op":"add"}',
    });
    expect(parseEventEnvelope(data).event.type).toBe("ui.patch");
  });

  it("accepts ui.patch with snapshot object payload", () => {
    const data = envelope({
      type: "ui.patch",
      surfaceId: "main",
      component: "Form",
      patchMode: "snapshot",
      payload: { fields: ["a", "b"] },
    });
    const parsed = parseEventEnvelope(data);
    expect(parsed.event).toMatchObject({
      type: "ui.patch",
      patchMode: "snapshot",
    });
  });

  it("accepts tool.approval_required with optional expiresAt", () => {
    const data = envelope({
      type: "tool.approval_required",
      stepId: "step_42",
      toolName: "send_email",
      args: { to: "a@b.c", subject: "hi" },
      riskLevel: "high",
      expiresAt: 1_700_000_100_000,
    });
    const parsed = parseEventEnvelope(data);
    expect(parsed.event).toMatchObject({
      type: "tool.approval_required",
      riskLevel: "high",
    });
  });

  it("accepts tool.approval_resolved approve/reject/edit", () => {
    for (const decision of ["approve", "reject"] as const) {
      const data = envelope({
        type: "tool.approval_resolved",
        stepId: "step_42",
        idempotencyKey: `key_${decision}`,
        decision,
        reviewer: "alice",
      });
      expect(parseEventEnvelope(data).event).toMatchObject({ decision });
    }

    const edit = envelope({
      type: "tool.approval_resolved",
      stepId: "step_42",
      idempotencyKey: "key_edit",
      decision: "edit",
      editedArgs: { to: "edited@b.c" },
    });
    expect(parseEventEnvelope(edit).event).toMatchObject({
      decision: "edit",
      editedArgs: { to: "edited@b.c" },
    });
  });

  it("rejects tool.approval_resolved edit without editedArgs", () => {
    const result = safeParseEventEnvelope(
      envelope({
        type: "tool.approval_resolved",
        stepId: "step_42",
        idempotencyKey: "key_edit",
        decision: "edit",
      }),
    );
    expect(result.success).toBe(false);
  });

  it("accepts run.checkpoint for every RunStatus", () => {
    for (const status of RUN_STATUSES) {
      const data = envelope({
        type: "run.checkpoint",
        status,
        lastCompletedStepId: "step_1",
        uiStateSnapshot: { surfaces: {} },
      });
      expect(parseEventEnvelope(data).event).toMatchObject({
        type: "run.checkpoint",
        status,
      });
    }
  });

  it("accepts run.error codes", () => {
    for (const code of [
      "MODEL_ERROR",
      "TOOL_TIMEOUT",
      "SCHEMA_INVALID",
      "ABORTED",
    ] as const) {
      const data = envelope({
        type: "run.error",
        code,
        message: `failed: ${code}`,
        recoverable: code !== "ABORTED",
      });
      expect(parseEventEnvelope(data).event).toMatchObject({ code });
    }
  });

  it("accepts Open-Core meta (tenantId, approvalPolicyId, usage)", () => {
    const data = envelope(
      {
        type: "run.checkpoint",
        status: "streaming",
        uiStateSnapshot: {},
      },
      {
        seq: 7,
        meta: {
          tenantId: "tenant_acme",
          approvalPolicyId: "policy_strict",
          usage: {
            inputTokens: 120,
            outputTokens: 45,
            costUsd: 0.0123,
          },
        },
      },
    );
    const parsed = parseEventEnvelope(data);
    expect(parsed.meta).toEqual({
      tenantId: "tenant_acme",
      approvalPolicyId: "policy_strict",
      usage: {
        inputTokens: 120,
        outputTokens: 45,
        costUsd: 0.0123,
      },
    });
    expect(parsed.seq).toBe(7);
  });
});

describe("invalid payloads", () => {
  it("rejects wrong schemaVersion", () => {
    const result = EventEnvelopeSchema.safeParse({
      ...envelope({
        type: "run.error",
        code: "MODEL_ERROR",
        message: "x",
        recoverable: true,
      }),
      schemaVersion: "0.2",
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative seq", () => {
    const result = safeParseEventEnvelope(
      envelope(
        {
          type: "ui.patch",
          surfaceId: "s",
          component: "c",
          patchMode: "delta",
          payload: {},
        },
        { seq: -1 },
      ),
    );
    expect(result.success).toBe(false);
  });

  it("rejects unknown event type", () => {
    const result = safeParseEventEnvelope({
      schemaVersion: SCHEMA_VERSION,
      runId: "r",
      threadId: "t",
      seq: 0,
      timestamp: 1,
      event: { type: "ui.unknown", surfaceId: "s" },
    });
    expect(result.success).toBe(false);
  });

  it("rejects missing required envelope fields", () => {
    const result = safeParseEventEnvelope({
      schemaVersion: SCHEMA_VERSION,
      event: {
        type: "run.error",
        code: "MODEL_ERROR",
        message: "x",
        recoverable: false,
      },
    });
    expect(result.success).toBe(false);
  });

  it("rejects invalid riskLevel", () => {
    const result = safeParseEventEnvelope({
      schemaVersion: SCHEMA_VERSION,
      runId: "run_1",
      threadId: "thread_1",
      seq: 0,
      timestamp: 1_700_000_000_000,
      event: {
        type: "tool.approval_required",
        stepId: "s",
        toolName: "t",
        args: {},
        riskLevel: "critical",
      },
    });
    expect(result.success).toBe(false);
  });

  it("parseEventEnvelope throws on invalid input", () => {
    expect(() => parseEventEnvelope({ nope: true })).toThrow();
  });
});

describe("isValidRunTransition", () => {
  const cases: Array<[RunStatus, RunStatus, boolean]> = [
    ["idle", "streaming", true],
    ["idle", "aborted", true],
    ["idle", "completed", false],
    ["idle", "idle", false],
    ["streaming", "suspended_approval", true],
    ["streaming", "completed", true],
    ["streaming", "aborted", true],
    ["streaming", "failed", true],
    ["streaming", "idle", false],
    ["suspended_approval", "streaming", true],
    ["suspended_approval", "aborted", true],
    ["suspended_approval", "failed", true],
    ["suspended_approval", "completed", false],
    ["completed", "streaming", false],
    ["aborted", "idle", false],
    ["failed", "streaming", false],
  ];

  it.each(cases)("%s → %s === %s", (from, to, expected) => {
    expect(isValidRunTransition(from, to)).toBe(expected);
  });
});
