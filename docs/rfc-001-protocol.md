# RFC-001: durable-agui Protocol v0.1

**Status:** Accepted (Week 1 foundation)  
**Schema version:** `"0.1"`  
**License:** MIT

## Motivation

[AG-UI 1.0](https://docs.ag-ui.com/spec/1.0/) defines a rich agent↔UI event model
(state snapshots/deltas, activity, run lifecycle, interrupt/resume). It does
**not** specify durable replay, open-core storage boundaries, or first-class
Human-in-the-Loop approval records with idempotency.

`durable-agui` wraps AG-UI-compatible semantics in a **resumable envelope** so
self-hosted agents can:

1. Survive client disconnect without treating it as an explicit abort
2. Gate tool execution behind durable approval decisions
3. Checkpoint UI state for reconnect

## Envelope invariants

Every wire event is an `EventEnvelope`:

| Field | Rule |
| --- | --- |
| `schemaVersion` | Must be `"0.1"` |
| `runId` / `threadId` | Non-empty strings |
| `seq` | Monotonically increasing non-negative integer **per run** |
| `timestamp` | UTC epoch milliseconds |
| `meta` | Optional Open-Core slot (`tenantId`, `approvalPolicyId`, `usage`) |
| `event` | One of five `AgentEvent` variants |

### Monotonic `seq` and `Last-Event-ID`

- Producers assign `seq` starting at `0` (or `1`) and never reuse a value for a run.
- Consumers reconnect with the SSE `Last-Event-ID` header (or equivalent) set to
  the last successfully applied `seq`.
- Stores MUST serve `readFromSeq(runId, lastSeq)` as **exclusive** lower bound
  (`seq > lastSeq`), ordered ascending.
- Gaps are a protocol violation; consumers SHOULD fail closed or request a
  checkpoint resync rather than invent missing events.

### Disconnect ≠ abort

| Signal | Meaning |
| --- | --- |
| Client TCP/SSE drop | Transient; run stays `streaming` or `suspended_approval`; replay on reconnect |
| Explicit `stop()` / `AbortController.abort()` | Producer emits `run.error` with `code: "ABORTED"` and transitions to `aborted` |

Implementations MUST NOT mark a run aborted solely because the UI disconnected.

### Idempotent approval transitions

1. `tool.approval_required` suspends the run (`suspended_approval`).
2. `tool.approval_resolved` carries a unique `idempotencyKey`.
3. `EventStore.recordApprovalDecision` MUST be idempotent on
   `(runId, idempotencyKey)` — duplicate client retries return the same stored
   decision and MUST NOT double-apply side effects.
4. Valid decisions: `approve` | `reject` | `edit` (`edit` requires `editedArgs`).

### RunStatus state machine

```
idle → streaming → suspended_approval → streaming → completed
                 ↘ aborted | failed
idle → aborted
```

Terminal states: `completed`, `aborted`, `failed`.  
Self-transitions are invalid at the state-machine layer (checkpoint events may
*report* the current status without re-entering it).

See `isValidRunTransition` in `@durable-agui/protocol`.

## Core events

1. **`ui.patch`** — delta or snapshot for a named surface/component  
2. **`tool.approval_required`** — HITL gate  
3. **`tool.approval_resolved`** — idempotent decision  
4. **`run.checkpoint`** — durable UI + status snapshot  
5. **`run.error`** — `MODEL_ERROR` \| `TOOL_TIMEOUT` \| `SCHEMA_INVALID` \| `ABORTED`

## AG-UI 1.0 mapping (initial)

| AG-UI 1.0 | durable-agui |
| --- | --- |
| `STATE_DELTA` | `ui.patch` (`patchMode: "delta"`) |
| `STATE_SNAPSHOT` | `ui.patch` (`patchMode: "snapshot"`) |
| `ACTIVITY_SNAPSHOT` / `ACTIVITY_DELTA` | `ui.patch` |
| `RUN_ERROR` | `run.error` |
| `RUN_FINISHED` + interrupt outcome | `tool.approval_required` (per interrupt) |
| `RUN_FINISHED` + success | `run.checkpoint` (`status: "completed"`) |
| `RUN_FINISHED` + cancelled | `run.error` (`ABORTED`) |

Adapter: `mapAguiEventToAgentEvents` in `@durable-agui/protocol`.

## Open-Core boundaries

- **Protocol + `EventStore` interface** are MIT open-core.
- **`meta`** is the extension slot for tenancy, approval policies, and usage
  accounting without forking event discriminators.
- Concrete store backends and commercial policy engines plug in behind
  `EventStore` (`append`, `readFromSeq`, `getLatestCheckpoint`,
  `recordApprovalDecision`).

## Out of scope for v0.1

- Wire transport framing (SSE vs WebSocket)  
- Encryption / multi-tenant isolation guarantees  
- Full AG-UI parity for text/tool streaming events  

---

*Package:* `@durable-agui/protocol`  
*Tests:* `packages/protocol/src/*.test.ts`
