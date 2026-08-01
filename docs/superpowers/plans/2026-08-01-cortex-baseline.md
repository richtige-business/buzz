# Cortex Baseline — 2026-08-01

Measured against the real vault at `/Users/lucrobuste/Desktop/Deins/cortex`
before the rebuild, so the improvement can be checked rather than asserted.

## Vault

| | |
|---|---|
| Markdown documents | 622 |
| Total bytes | 3,873,586 (3.9 MB) |

## What the current implementation does on every change

`importPersonalCortex` reads the whole vault on load *and* on every filesystem
watch event, then re-projects the entire corpus. The floor for that, measured
with `desktop/scripts/cortex-baseline.mjs` over three runs:

| Run | Full vault walk + read |
|---|---|
| 1 | 4,026 ms |
| 2 | 2,784 ms |
| 3 | 2,447 ms |

Split out (single run, sequential reads):

| Phase | Time |
|---|---|
| Directory walk alone | 1,048 ms |
| Reading 622 files | 4,282 ms |

That is roughly **4–7 ms per file** — one to two orders of magnitude slower
than a healthy local disk should manage for files averaging 6 KB. See the
confound below.

These numbers are the floor *before* markdown parsing, corpus projection,
graph layout, and React rendering, all of which run on top of them for every
single keystroke in a watched file.

## Confounding factor: the disk is full

```
/dev/disk3s5   228Gi   184Gi   200Mi   100%   /System/Volumes/Data
```

**200 MB free on a 228 GB volume.** A nearly-full APFS volume degrades both
read and write throughput badly, and it is very likely inflating every number
above. Any measurement taken in this state is an upper bound, not a clean
baseline.

Consequences:

1. The per-file read cost above cannot be attributed to the architecture alone.
   The re-read-everything design is still the primary problem — it is what
   makes per-file cost matter at all — but the multiplier is environmental.
2. A Rust build of the desktop crate cannot run until space is freed, so the
   vault core cannot be compiled or tested on this machine right now.

## Not yet measured

The five app-level budgets in the spec (cold start to interactive tree, delta
after single-file change, explorer scroll frame time, document open, peak JS
heap) require running the desktop app with a DevTools performance recording.
That is blocked on the same disk-space problem — the app needs a build.

Take these once space is free, and record them here before Task 14's
performance gate is written.
