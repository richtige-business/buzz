## Task 1: Cortex composition foundation

**Files:**
- Create: `desktop/src/features/brain/lib/cortexModule.ts`
- Create: `desktop/src/features/brain/lib/cortexComposition.ts`
- Test: `desktop/src/features/brain/lib/cortexComposition.test.mjs`
- Modify: `desktop/src/features/brain/lib/buildBrainGraph.ts`
- Modify: `desktop/src/features/brain/lib/mergeCortexFiles.ts`

**Interfaces:**

```ts
export type CortexModuleId = string;
export type CortexModule = {
  id: CortexModuleId;
  title: string;
  parentId: CortexModuleId | null;
  source: "local" | "relay";
  visibility: "private" | "shared" | "public";
  files: CortexFile[];
};
export function composeCortex(modules: readonly CortexModule[], mountedIds: readonly CortexModuleId[]): CortexFile[];
```

- [ ] Write failing tests proving that nested mounted modules retain document IDs, duplicate IDs resolve deterministically, and an unmounted module contributes no nodes or edges.
- [ ] Run the focused Node test and verify it fails because the composition module does not exist.
- [ ] Implement the module and composition types with no UI state or relay knowledge.
- [ ] Refactor `loadBrainGraph` to accept the composed corpus, then retain its current local+relay behaviour through adapters.
- [ ] Run focused composition, extraction, pipeline, and merge tests; then run `pnpm typecheck` and `pnpm check`.
- [ ] Commit the independently working composition foundation with `git commit -s`.

