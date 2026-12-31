import { describe, expect, it } from "vitest";
import {
  mapAguiEventToAgentEvents,
  mapAguiStreamToAgentEvents,
  type AguiEvent,
} from "./agui-adapter.js";
import { AgentEventSchema } from "./events.js";

describe("mapAguiEventToAgentEvents", () => {
  it("maps STATE_DELTA → ui.patch delta", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "STATE_DELTA",
      delta: [{ op: "replace", path: "/count", value: 2 }],
    });
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      type: "ui.patch",
      patchMode: "delta",
      component: "agent-state",
    });
    expect(AgentEventSchema.parse(mapped[0])).toBeTruthy();
  });

  it("maps STATE_SNAPSHOT → ui.patch snapshot", () => {
    const mapped = mapAguiEventToAgentEvents(
      {
        type: "STATE_SNAPSHOT",
        snapshot: { count: 1, phase: "ready" },
      },
      { surfaceId: "canvas", stateComponent: "RootState" },
    );
    expect(mapped[0]).toEqual({
      type: "ui.patch",
      surfaceId: "canvas",
      component: "RootState",
      patchMode: "snapshot",
      payload: { count: 1, phase: "ready" },
    });
  });

  it("maps ACTIVITY_SNAPSHOT → ui.patch snapshot", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "ACTIVITY_SNAPSHOT",
      messageId: "act_1",
      activityType: "progress-bar",
      content: { percent: 40 },
    });
    expect(mapped[0]).toMatchObject({
      type: "ui.patch",
      component: "progress-bar",
      patchMode: "snapshot",
      payload: { messageId: "act_1", percent: 40 },
    });
  });

  it("maps ACTIVITY_DELTA → ui.patch delta", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "ACTIVITY_DELTA",
      messageId: "act_1",
      activityType: "progress-bar",
      patch: [{ op: "replace", path: "/percent", value: 80 }],
    });
    expect(mapped[0]).toMatchObject({
      type: "ui.patch",
      patchMode: "delta",
      payload: {
        messageId: "act_1",
      },
    });
  });

  it("maps RUN_ERROR → run.error with code normalization", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "RUN_ERROR",
      message: "tool hung",
      code: "tool-timeout",
    });
    expect(mapped[0]).toEqual({
      type: "run.error",
      code: "TOOL_TIMEOUT",
      message: "tool hung",
      recoverable: true,
    });
  });

  it("maps RUN_ERROR abort codes as non-recoverable", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "RUN_ERROR",
      message: "stopped",
      code: "ABORTED",
    });
    expect(mapped[0]).toMatchObject({
      code: "ABORTED",
      recoverable: false,
    });
  });

  it("maps RUN_FINISHED interrupt → tool.approval_required", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "RUN_FINISHED",
      outcome: {
        type: "interrupt",
        interrupts: [
          {
            id: "int_1",
            reason: "destructive_write",
            message: "Delete production DB?",
            toolCallId: "call_9",
            expiresAt: "2026-01-01T00:00:00.000Z",
            metadata: { toolName: "drop_table" },
          },
        ],
      },
    });
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      type: "tool.approval_required",
      stepId: "call_9",
      toolName: "drop_table",
      riskLevel: "high",
      args: {
        interruptId: "int_1",
        reason: "destructive_write",
        prompt: "Delete production DB?",
      },
    });
    expect(
      mapped[0] &&
        mapped[0].type === "tool.approval_required" &&
        typeof mapped[0].expiresAt === "number",
    ).toBe(true);
  });

  it("maps RUN_FINISHED success → run.checkpoint completed", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "RUN_FINISHED",
      outcome: { type: "success" },
    });
    expect(mapped[0]).toEqual({
      type: "run.checkpoint",
      status: "completed",
      uiStateSnapshot: {},
    });
  });

  it("maps RUN_FINISHED cancelled → run.error ABORTED", () => {
    const mapped = mapAguiEventToAgentEvents({
      type: "RUN_FINISHED",
      outcome: { type: "cancelled" },
    });
    expect(mapped[0]).toMatchObject({
      type: "run.error",
      code: "ABORTED",
      recoverable: false,
    });
  });

  it("returns empty array for unknown AG-UI event types", () => {
    expect(
      mapAguiEventToAgentEvents({ type: "TEXT_MESSAGE_CONTENT" }),
    ).toEqual([]);
  });

  it("maps a mixed stream into a flat AgentEvent list", () => {
    const stream: AguiEvent[] = [
      { type: "STATE_SNAPSHOT", snapshot: { ok: true } },
      {
        type: "RUN_FINISHED",
        outcome: {
          type: "interrupt",
          interrupts: [{ id: "i1", reason: "approval", toolCallId: "t1" }],
        },
      },
      { type: "RUN_ERROR", message: "later failure", code: "MODEL_ERROR" },
    ];
    const mapped = mapAguiStreamToAgentEvents(stream, { surfaceId: "s1" });
    expect(mapped.map((e) => e.type)).toEqual([
      "ui.patch",
      "tool.approval_required",
      "run.error",
    ]);
    for (const event of mapped) {
      expect(AgentEventSchema.safeParse(event).success).toBe(true);
    }
  });
});
