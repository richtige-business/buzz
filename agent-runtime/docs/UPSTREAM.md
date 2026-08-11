# Merging from upstream

> **Note (since this code moved into `buzz/agent-runtime/`):** the procedure
> below was written when this fork lived in its own standalone repository
> (`richtige-business/dein-agent`) with its own `upstream` remote and did its
> own `git merge upstream/main`. That standalone repo is now the curation
> workspace: pull upstream there, merge, re-trim, re-verify, then re-import
> the result into `buzz/agent-runtime/` via `git subtree`. Nothing in the
> `buzz` repository itself tracks upstream automatically, and updates here
> are hand-ported and curated, not auto-merged — see
> `agent-runtime/README.md` for the current top-level picture. The mechanics
> below (the narrow rebrand strategy, `scripts/rebrand.sh`) are still exactly
> how a curated update is produced in the standalone repo.

This repository is a fork of [nousresearch/hermes-agent](https://github.com/nousresearch/hermes-agent),
white-labeled as "dein agent" via `scripts/rebrand.sh`. The fork strategy is
deliberately narrow (see that script's header comment and
`.superpowers/sdd/PHASE1_DURCHSTICH/task-2-brief.md`): only a handful of
user-visible strings are changed, and no Python module, package, function,
or internal identifier is renamed. This keeps `git merge upstream/main`
tractable indefinitely instead of turning into a from-scratch reimplementation
after every upstream release.

## One-time setup (already done in this clone)

```bash
git remote add upstream https://github.com/nousresearch/hermes-agent
```

Verify it:

```bash
git remote -v
# upstream  https://github.com/nousresearch/hermes-agent (fetch)
# upstream  https://github.com/nousresearch/hermes-agent (push)
```

There is intentionally no `origin` remote requirement documented here; wire
up wherever this fork's canonical remote actually lives (private GitHub org,
internal git host, etc.) separately.

## Regular update procedure

1. **Fetch upstream:**

   ```bash
   git fetch upstream
   ```

2. **Merge into your working branch** (this repo currently develops on
   `dein-agent`):

   ```bash
   git checkout dein-agent
   git merge upstream/main
   ```

   Conflicts are expected primarily in the exact lines `rebrand.sh` touches
   (see below) — everywhere else, upstream's changes should apply cleanly
   because the fork does not rename anything upstream also touches.

3. **Resolve conflicts.** For files `rebrand.sh` modifies, prefer taking
   upstream's structural/logic changes and re-applying the rebrand's literal
   string substitutions afterward (step 4 does this for you automatically
   for anything `rebrand.sh` still recognizes verbatim; only a genuine
   structural conflict needs manual resolution).

4. **Re-run the rebrand script.** This is the step that makes step 3 mostly
   mechanical: `rebrand.sh` is idempotent and re-applies cleanly even after
   a merge, as long as the surrounding code upstream shipped still matches
   the patterns it looks for (if upstream rewrote one of the touched lines
   entirely, the substitution silently no-ops on that one spot — see
   "when rebrand.sh silently does nothing" below).

   ```bash
   bash scripts/rebrand.sh
   git status   # confirm what changed
   ```

5. **Verify nothing broke:**

   ```bash
   bash scripts/smoke-headless.sh
   ```

   This is the same headless gateway smoke test used to validate the fork
   after the initial rebrand (Task 1 + Task 2 of Phase 1 Durchstich). A
   green run here is the practical definition of "the merge didn't break
   the embedding surface."

6. **Run the full test suite** if changes touched anything beyond the
   headless gateway path (`scripts/run_tests.sh` or equivalent — see the
   main README/CONTRIBUTING for the project's test invocation).

7. **Commit** the merge and the rebrand's re-application as usual. Keep them
   as separate commits (merge commit, then a small "re-apply rebrand"
   commit if `rebrand.sh` changed anything) so the history stays legible
   about what came from upstream vs. what is fork-local.

## When `rebrand.sh` silently does nothing

`rebrand.sh` matches exact, literal strings (see its inline comments per
section A–E). If upstream rewrites one of those exact lines — e.g.
reformats `_get_platform_default_hermes_home()` in `hermes_constants.py`,
or changes the wording of `DEFAULT_AGENT_IDENTITY` in
`agent/prompt_builder.py` — the corresponding substitution in `rebrand.sh`
will not find its pattern and will leave that spot un-rebranded.

This used to be silent (the script's only output was "No changes" either
way — the same message for "already applied" and for "patterns stopped
matching"). It no longer is: `rebrand.sh` now ends with a **post-condition
pass** that re-reads every touched file from disk and asserts the intended
end state directly (identity strings, home default, update check disabled,
no user-visible upstream brand in the live prompts) — independent of
whether that run changed anything. If any assertion fails, the script
prints exactly which one and exits non-zero. Since scope E disables the
outbound update check, a regression there is not just cosmetic: an
unnoticed no-op would silently re-enable `git ls-remote` against
nousresearch.com on every customer start, which is exactly why this is a
hard failure and not a warning.

After a merge that touches any of the five surfaces (A–E, see the script
header), run `bash scripts/rebrand.sh` and read its output: a non-zero exit
with `POST-CONDITION FAILURES: ...` means a pattern stopped matching and
needs updating in `rebrand.sh` to match upstream's new wording before you
can trust the branch again. `git status` after running it is still useful
for seeing *which* files changed, but is no longer the only signal that
something regressed.

## Do not

- Do not merge upstream directly into a branch that has already been
  rebranded without re-running `rebrand.sh` afterward — the merge will
  reintroduce upstream's original "hermes"/"Nous" strings in the five
  touched surfaces, and nothing will catch that except this step.
- Do not "fix" merge conflicts in the touched surfaces by hand-typing the
  rebranded string inline. Let `rebrand.sh` do it, so the file stays in
  sync with what the script expects to find on the *next* merge too.
