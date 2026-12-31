# durable-agui

**Self-hosted, MIT-licensed, resumable Agent UI & Human-in-the-Loop approval engine** compatible with [AG-UI 1.0](https://docs.ag-ui.com/spec/1.0/) event semantics.

AG-UI standardizes how agents talk to UIs. **durable-agui** adds what production HITL needs on top:

- Monotonic `seq` + `Last-Event-ID` replay across reconnects
- Explicit abort (`stop()` / `AbortController`) vs silent client disconnect
- Idempotent tool approval records
- Open-Core `EventStore` + `meta` boundaries from day one

> Week 1 status: **protocol RFC v0.1 + monorepo skeleton**. No published web app.

## Monorepo layout

```
packages/
  protocol/   @durable-agui/protocol   — types, Zod schemas, AG-UI adapter
  server/     @durable-agui/server     — EventStore interface (Open-Core)
  react/      @durable-agui/react      — typed placeholder (Week 5 hooks)
apps/
  demo/       placeholder README for the zero-API-key interactive demo
docs/
  rfc-001-protocol.md
  postmortems/
evals/        planned boundary-case corpus
benchmarks/   planned FPS / reconnect / cost benches
```

## Requirements

- Node.js **≥ 20**
- [pnpm](https://pnpm.io/) **9+**

## Local development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Filter to one package:

```bash
pnpm --filter @durable-agui/protocol test
pnpm --filter @durable-agui/protocol build
```

## Protocol at a glance

Five core events inside an `EventEnvelope` (`schemaVersion: "0.1"`):

| Event | Role |
| --- | --- |
| `ui.patch` | Delta or snapshot UI update |
| `tool.approval_required` | Suspend for HITL |
| `tool.approval_resolved` | Idempotent approve / reject / edit |
| `run.checkpoint` | Durable status + UI snapshot |
| `run.error` | Typed failure (`MODEL_ERROR`, `TOOL_TIMEOUT`, `SCHEMA_INVALID`, `ABORTED`) |

Details: [`docs/rfc-001-protocol.md`](./docs/rfc-001-protocol.md)

## License

[MIT](./LICENSE)
