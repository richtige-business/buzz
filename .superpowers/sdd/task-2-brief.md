## Task 2: Native Cortex source and migration adapters

**Files:**
- Create: `desktop/src/features/brain/lib/cortexSources.ts`
- Create: `desktop/src/features/brain/lib/cortexImport.ts`
- Modify: `desktop/src/features/brain/lib/readCortex.ts`
- Modify: `desktop/src-tauri/src/commands/cortex.rs`
- Test: `desktop/src/features/brain/lib/cortexSources.test.mjs`
- Test: `desktop/src-tauri/src/commands/cortex_tests.rs`

- [ ] Write failing tests for importing the existing vault as one stable personal module, preserving Markdown and frontmatter byte-for-byte.
- [ ] Implement source adapters that convert existing filesystem and relay records into `CortexModule`, without changing source content.
- [ ] Add a Tauri import command with path validation and structured import results; register it in the commands module and Tauri handler.
- [ ] Keep filesystem watch and relay subscription behind the adapter contract and verify an update reloads only the affected module.
- [ ] Run the Rust Cortex command tests plus desktop focused tests and quality gates.
- [ ] Commit the importable personal Cortex module.

