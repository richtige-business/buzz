# Handover — Deins/Buzz, 2026-08-10

You are taking over mid-task. Read this fully before touching anything.

## The one rule the previous session broke

**Verify every fix in the running app before reporting it.** Typecheck and unit
tests only prove it compiles. Three "fixes" were reported today that were never
observed working; two of them provably could not have worked. Do not repeat this.
When you cannot observe, say so explicitly instead of implying success.

---

## 1. Repo state (all pushed)

- Working checkout: `~/Code/buzz-reconcile`, branch `main`, remote
  `richtige-business/buzz`.
- **Single branch by design.** `feat/deins-workspace-shell` and
  `feat/deins-workspace-shell-luc-merge` were deleted after verifying both were
  fully contained in `main` (`git merge-base --is-ancestor` → 0 commits lost).
  Do not recreate branches without asking; Luc explicitly wants one.
- `main` = `b6b77f0e`.
- Superproject `richtige-business/Deins` `main` = `3b0024d`: runtime submodule
  bumped to `4d75fcff`, `.gitmodules` now tracks `main`, and the stale
  `cortex-product` submodule entry (declared but with no gitlink in the tree)
  was removed.

## 2. Uncommitted work in `~/Code/buzz-reconcile`

### a) Chat UI rework — Luc's request, not yet visually confirmed
- **new** `desktop/src/features/workspace/ui/conversationFrame.ts` — shared
  constants so the two conversation surfaces stop drifting.
- `WorkspaceConversationSurface.tsx` — panel is flat (no border/shadow/card),
  composer floats over it, capped `max-w-2xl` and centred. The old mechanism
  (negative `bottom` offset, spacer, `overflow-visible` overrides via `:has()`)
  is gone; net ~35 lines smaller. The composer overlay was already
  `absolute bottom-0` — it was only being pushed out artificially.
- `chat/AgentTerminalChat.tsx` — same treatment; composer in a
  `pointer-events-none` layer with `pointer-events-auto` on the bar itself.
- `tests/e2e/deins-workspace.spec.ts` — `03c` rewritten (it asserted the old
  "composer below the window"), `03d` added for the flat panel. **NOT RUN.**
- `docs/superpowers/specs/2026-08-01-spaces-conversation-terminal-design.md` —
  dated revision note, because this inverts a documented decision. The spec had
  explicitly specified card + composer-below + "not WorkspaceComposer".

Decision taken with Luc: keep the real `MessageComposer` (drafts, attachments,
mentions) and restyle it, rather than swapping in the dashboard's fixture
composer.

### b) `personalAgentConversations.ts` — `memberCount === 2` → `< 3`
Makes it the exact complement of `shouldPromotePersonalAgentConversation`.
Defensible on its own, **but it is NOT the reported bug's cause** (see §3) and
was twice mis-reported as the fix. Consider reverting to keep the diff honest.

### c) `WorkspaceScopeSwitch.tsx` — Home "+" button
Was wired to `onNewMessage` = Buzz's native DM picker (the "Slack-like UI" Luc
complained about). Now calls `shell.endChat()` + `navigate({to:"/"})`.
**This is still wrong**: on Home you are already at `/`, so it is a visible
no-op. Luc reported exactly that. Needs a real design: probably clear the
pending chat *and* focus the dashboard composer.

### d) Biome cleanup — this unblocked `just ci`
`just ci` was failing on `desktop-check` before any test ran. Fixed: 6 format
issues, `useLiteralKeys` ×5, `useTemplate` ×2, `noNonNullAssertion` ×4 in
`brain/engine/{derive,normalise}.ts`, and the a11y pair in
`WorkspaceVaultRow.tsx` (added `role`/`tabIndex`/`onKeyDown`, plus one justified
`biome-ignore` for `useSemanticElements` — a real `<button>` cannot be used
because it contains the arrow button).
Now: biome clean across 1874 files, `tsc` clean, 4002 unit tests green.

### e) ⚠️ TWO TEMPORARY DIAGNOSTICS — REMOVE BEFORE COMMITTING
Both in `desktop/src-tauri/src/commands/channels.rs`, marked
`TEMPORARY DIAGNOSTIC`:
- `CHANNEL-DIAG` — prints the five inputs `isPersonalAgentConversation` uses,
  per channel, on every `get_channels`.
- `CREATE-DIAG` — prints the args arriving in the `create_channel` command.
  **This one has not produced output yet.** It needs Luc to create one chat.

## 3. The actual open bug, with hard evidence

**Symptom:** chats started from the Home dashboard appear under *Channels* in
Spaces instead of *Recent chats* in Home.

**Measured** (`CHANNEL-DIAG`, against the real relay, all 19 channels):

```
CHANNEL-DIAG name="hi"  kind=None type="stream" vis="private" members=2
CHANNEL-DIAG name="bih" kind=None type="stream" vis="private" members=2
CHANNEL-DIAG name="H"   kind=None type="stream" vis="private" members=2
```

`conversation_kind` is `None` on **every** channel. `isPersonalAgentConversation`
therefore fails on its *first* condition, and no amount of `memberCount` tuning
can matter. `channel_type`, `visibility` and `member_count` are all correct.

**Read path is proven innocent**: `nostr_convert.rs` reads `channel_type`,
`visibility` and `conversation_kind` with the same `first_tag_value(...)` helper
from the same event. The first two work. So the tag is absent from the event.

**Write path reads correct in this repo:**
`createChannel({conversationKind})` → Tauri `create_channel(conversation_kind)`
→ `build_create_channel` pushes the tag → **kind 9007**. The fork's relay reads
it at `ingest.rs:2146` (inside the kind-9007 branch) and stores it via
`create_channel_with_id_and_conversation_kind`; `side_effects.rs:1122` emits it
back.

**Unresolved fork in the road — this is where to continue:**
1. The frontend never actually sends it (arg naming, or a different code path).
   → `CREATE-DIAG` answers this the moment one chat is created.
2. The relay drops it. Note `luc.communities.buzz.xyz` is a **hosted community
   on Block's infrastructure**, while `conversation_kind` support landed in the
   *fork* in commit `0275bacd` (2026-08-01, includes a DB migration). A hosted
   upstream relay would silently ignore the tag. NIP-11 does not distinguish
   them (both report version 0.2.0, software `github.com/block/buzz` — the URL
   is hardcoded in the fork too).
   → Clean test: point the app at the **local** relay (`ws://localhost:3000`,
   definitely running fork code) or at Luc's own Railway relay
   (`wss://relay-production-ebe9.up.railway.app`, deployed 2026-08-06 from this
   clone, so it has `0275bacd`), create a chat, and re-read. If it persists
   there but not on the hosted community, the hosted relay is the answer and the
   fix is infrastructural, not code.

A `--conversation-kind` flag on `buzz channels create` would make this testable
without the GUI. The CLI currently cannot set it.

## 4. Environment gotchas — expensive to rediscover

- **`just` is not on PATH.** Use `./bin/just` (hermit).
- **`/usr/local/bin/docker` is a dangling symlink** to `~/Desktop/Docker.app`.
  Prepend `/Applications/Docker.app/Contents/Resources/bin` to PATH.
- **The Tauri instance identity derives from the branch name**
  (`scripts/instance-env.sh`). Renaming the branch changes the app-data dir
  (`~/Library/Application Support/xyz.block.buzz.app.dev.<slug>`), which means a
  different agent store *and* a different webview localStorage — so agents and
  the community list appear to vanish. This happened today when
  `feat/deins-workspace-shell` became `main`. The old profile's
  `managed-agents.json` was copied into `...dev.main` (backup alongside it).
- **Agents are filtered by strict relay-URL equality**
  (`workspaceAgentRoster.ts`). Luc's real agents carry
  `wss://luc.communities.buzz.xyz`; against any other relay the bar is empty and
  starting a chat silently does nothing.
- **Luc's real data is on `wss://luc.communities.buzz.xyz`, never in the local
  Postgres.** Hours were wasted querying the wrong database.
- **Disk filled to 100% today.** That corrupted Docker's Linux VM (ext4 journal
  abort while Postgres was writing); `Docker.raw` had to be deleted and the VM
  recreated, so **all local containers and volumes are gone**. It also caused
  macOS to evict iCloud files, which is why `~/Desktop/Deins/.git/config` became
  a `dataless` placeholder and every git command there hangs forever. For Deins,
  work from a throwaway non-iCloud clone (see the `project_deins_repo` memory).
- **Committing:** DCO is enforced — always `git commit -s`. The lefthook
  pre-commit runs fmt/clippy/biome/dart across 26 crates and exceeds 10 minutes;
  `LEFTHOOK=0 git commit -s` is acceptable when `pnpm typecheck`, `pnpm test` and
  `biome check` have been run.
- Ports: relay 3000, Vite 52887. Kill stale listeners before `just dev` — a
  leftover Vite makes it fail with "Port 52887 is already in use".

## 5. Suggested order of work

1. Get `CREATE-DIAG` output — one chat creation answers §3 immediately.
2. Fix the real cause of the routing bug; revert (b) if it proves irrelevant.
3. Fix the Home "+" properly (c).
4. Let Luc look at the chat UI (a), then run the e2e suite.
5. Remove both diagnostics, commit, push.

Luc is fluent in German and English and has been dealing with this all day —
be concise, show evidence, and do not claim anything you have not seen.
