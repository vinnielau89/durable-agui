# Benchmarks

Planned performance harness for durable-agui.

## Metrics

| Metric | What it measures |
| --- | --- |
| **FPS** | UI patch apply rate under sustained `ui.patch` streams |
| **Long Task** | Main-thread blocking while applying large snapshots / reconnect catch-up |
| **P50 / P95 reconnect latency** | Time from reconnect request → first replayed event applied |
| **Token cost** | Aggregated `meta.usage` vs baseline agent runs (regression guard) |

## Intended layout

```
benchmarks/
  scripts/         # runnable benches (Node + optional browser)
  fixtures/        # recorded event streams
  results/         # local outputs (gitignored)
  README.md
```

## Status

Week 1: structure only. Benchmarks require a working transport + React client.
