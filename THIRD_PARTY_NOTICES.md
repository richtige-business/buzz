# Third-Party Notices

This internal document records the license and attribution obligations for
code this repository is built on. It exists to satisfy the MIT license's
notice requirement; it is **not** user-facing product branding, and nothing
here should appear in the running product's help text, prompts, or UI (see
`docs/UPSTREAM.md` and `scripts/rebrand.sh` for how those surfaces are kept
separate).

## Upstream project

This repository is a fork of:

- **Project:** hermes-agent
- **Upstream:** https://github.com/nousresearch/hermes-agent
- **Copyright:** Copyright (c) 2025 Nous Research
- **License:** MIT (full text preserved, unmodified, in [`LICENSE`](./LICENSE)
  at the repository root)

The MIT license requires that the above copyright notice and the license
text be included in all copies or substantial portions of the software.
This repository satisfies that by:

1. Keeping the original `LICENSE` file unmodified at the repository root.
2. Recording the upstream project name and copyright holder here.

## What "fork" means here, concretely

This repository is white-labeled for our own product ("dein agent", slug
`dein-agent`) via `scripts/rebrand.sh`, which changes a narrow, enumerated
set of user-visible surfaces (default config directory, CLI program name,
agent self-identity strings, a few default network endpoints — see the
script's own header comment and `.superpowers/sdd/PHASE1_DURCHSTICH/task-2-brief.md`
for the exact list). It deliberately does **not** rename Python packages,
modules, functions, or internal identifiers, and does not touch `tests/`,
`locales/`, or `website/`. This keeps the codebase mergeable against
`upstream` (see `docs/UPSTREAM.md`) and keeps the MIT attribution obligation
satisfiable without re-auditing thousands of internal identifiers that still
say "hermes" for engineering reasons.

## Other bundled third-party code

Python package dependencies (declared in `pyproject.toml` / `uv.lock`) carry
their own licenses and are not enumerated here; they are managed as normal
pip/uv dependencies, not vendored/forked code, and their license terms apply
independently of this fork.
