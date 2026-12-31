# Postmortems

Sanitized failure-trace writeups for real incidents (protocol bugs, reconnect
races, approval double-applies, etc.).

## Template

Copy into `YYYY-MM-DD-<short-slug>.md`:

```markdown
# Postmortem: <title>

- **Date:** YYYY-MM-DD
- **Severity:** low | medium | high
- **Schema version:** 0.1
- **Components:** protocol | server | react | demo

## Summary
One paragraph: what users saw and the blast radius.

## Timeline (UTC)
- HH:MM — …
- HH:MM — …

## Root cause
Technical cause (no customer PII / secrets). Prefer event `seq` ranges and
runId hashes over raw payloads when traces are sensitive.

## Detection
How we noticed (test, eval, customer report, metrics).

## Impact
Runs affected, data durability, incorrect approvals, etc.

## Fix
PR link + what changed.

## Action items
- [ ] …
- [ ] …

## Appendix
Sanitized event excerpts (redact tenantId, args, reviewer emails).
```

## Rules

- Never commit API keys, credentials, or personal data.
- Prefer hashed `runId` / `threadId` in public writeups.
- Link related eval cases once they exist under `/evals`.
