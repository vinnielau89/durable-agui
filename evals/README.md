# Evals

Planned home for **50–100 automated boundary-case evals** that pin protocol and
runtime behavior beyond unit tests.

## Intended layout

```
evals/
  cases/           # JSON or TS fixtures (one case per file)
  runners/         # harness that loads cases and asserts outcomes
  reports/         # generated summaries (gitignored artifacts)
  README.md
```

## Case categories (target)

| Bucket | Examples |
| --- | --- |
| Envelope / seq | Gaps, duplicate seq, negative seq, schemaVersion skew |
| Transitions | Illegal `RunStatus` jumps, terminal re-entry |
| Approvals | Missing `idempotencyKey`, double-submit, expired gate, edit without args |
| Reconnect | Mid-stream disconnect, checkpoint-only resync, Last-Event-ID exclusive bound |
| AG-UI adapter | Interrupt storms, unknown event types, code normalization |
| Store contract | Concurrent append, idempotent `recordApprovalDecision` |

## Status

Week 1: structure only. Case corpus and CI gate land after the in-memory
`EventStore` and SSE transport exist.
