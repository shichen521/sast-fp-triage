# SAST false-positive triage: 929 findings down to 21, without hiding real bugs

Static analysis on a real dependency tree is noisy. On one audit (539 files of vendored + first-party code, mixed Java/JS/Python), semgrep-style rules produced **929 raw findings**. Manually reading all 929 is the usual outcome: nobody does it, so the report becomes "N findings" and the client ignores it.

This repo is the triage layer we used to get from 929 to **21 deduplicated, exploitable-path-verified issues** while keeping recall at **4/5** of the ground-truth bugs we later confirmed by hand.

## Method

1. **Rule-level cost first.** For each rule, measure its raw count and its hit-rate on known-safe code (our own fixtures). A rule that fires 300 times on a 20-file sample is either broken or needs a sink constraint; drop or constrain it before reading findings.
2. **Dedup by (sink, taint-source-shape), not by file:line.** The same `Runtime.exec` reached from three routes is one finding with three entry points.
3. **Reachability in two passes.** Pass 1: is the sink on a request path (controller/handler registered in the router)? Pass 2: is the dangerous argument attacker-controlled after the sanitizer?
4. **Evidence per finding.** One paragraph: source → transform → sink, plus the exact request that reaches it. If we cannot write that paragraph, the finding is "unverified", not "valid".
5. **Keep the noise ledger.** Every dropped finding is logged with the reason (sanitized, constant, unreachable, test-only). The client can audit the drop decisions.

## Numbers (one audit, 2026-11)

| Stage | Count |
|---|---|
| Raw findings | 929 |
| After rule-level suppression | 214 |
| After (sink, source) dedup | 87 |
| Reached-path verified | 33 |
| Reported (deduped, exploitable) | 21 |
| Ground-truth bugs confirmed later | 5 → 4 found (recall 80%) |
| False positives in report | 2 (both "hardened config" assumptions) |

The 2 FPs came from assuming a reverse proxy sanitized a header; the app was also reachable directly. Fix: verify deployment topology before downgrading a finding.

## What did not work

- **ML triage / LLM-only triage** on the raw 929: too many plausible-sounding but wrong "this is safe because X" rationales. Fine as a second opinion on the 87, not as the filter.
- **Severity-only sorting**: the top 20 by CVSS contained 6 duplicates of the same sink.
- **Ignoring test code**: 41% of raw hits were in tests/fixtures; excluding them first is free.

## Files

- `triage.mjs` — reads semgrep JSON, applies suppression list, dedups by sink, emits a review sheet.
- `suppressions.yml` — rule-level suppressions with measured rates (the "noise ledger").
- `fixtures/` — sanitized/constant/test-only samples used to measure FP rate before touching real code.

MIT. Numbers are from one audit; method generalizes, counts do not.
