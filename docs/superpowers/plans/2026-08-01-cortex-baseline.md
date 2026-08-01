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
with `desktop/scripts/cortex-baseline.mjs`.

**First measurement, taken with 200 MB free on a 228 GB volume:**

| Run | Full vault walk + read |
|---|---|
| 1 | 4,026 ms |
| 2 | 2,784 ms |
| 3 | 2,447 ms |

Split out: directory walk 1,048 ms, reading 622 files 4,282 ms — roughly
4–7 ms per file for files averaging 6 KB.

**Second measurement, after freeing 27 GB of Rust build output:**

| Run | Full vault walk + read |
|---|---|
| 1 | 63 ms |
| 2 | 24 ms |
| 3 | 24 ms |

## The disk was the multiplier, not the architecture

A hundredfold difference, from freeing space alone. This is the single most
important number in this document, and it revises the problem statement:

- **Vault I/O is not the bottleneck.** 24 ms to read the entire vault means the
  re-read-everything design, while still wasteful, is not what makes the screen
  feel slow. The original 2.4–4.0 s figure was an artefact of a full APFS
  volume.
- **The other three causes stand and are now the whole story:** one corpus
  object in React state invalidating every downstream `useMemo`; 600+ graph
  nodes rendered as DOM by `@xyflow/react` with no virtualization; full
  document text held in memory twice per file.

Keep the volume above roughly 10% free. Rust build output regrows to tens of
gigabytes; `cargo clean` is the cheap remedy.

## Not yet measured

The five app-level budgets in the spec (cold start to interactive tree, delta
after single-file change, explorer scroll frame time, document open, peak JS
heap) require running the desktop app with a DevTools performance recording.
That is blocked on the same disk-space problem — the app needs a build.

Take these once space is free, and record them here before Task 14's
performance gate is written.
