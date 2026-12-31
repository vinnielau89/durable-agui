# Demo app (placeholder)

Week 1 ships the monorepo and protocol only — **no runnable demo yet**.

## Planned (later weeks)

A zero-API-key interactive demo that:

- Streams a local mock agent over SSE with `Last-Event-ID` reconnect
- Suspends on `tool.approval_required` and resumes after HITL decisions
- Replays UI patches from checkpoints after a simulated client disconnect

Until then, develop against `@durable-agui/protocol` unit tests:

```bash
pnpm --filter @durable-agui/protocol test
```
