# Quest and dialogue test fixtures

These fixtures are test-only. They are not admitted game content and are not read
by the production `content:build` or `validate` commands unless a test points
`--quests-dir` at them.

- `worked/` contains verbatim copies of the #42 worked schema fixtures from
  `research/20-quest-fixtures/`. They prove the core schemas and are not a
  production-layout corpus: the cast registry and dialogue scripts are omitted,
  the main quest is a chapter fragment, and their handler IDs are illustrative
  placeholders that are never admitted to the production handler registry.
- `corpus/` is a small production-layout test corpus used by the pipeline
  validation, lazy-manifest, loader, and negative tests. It is synthetic test
  data (no narrative content) exercising cast, flags, quests, dialogue,
  discoveries, and interactions. It also carries at least one validated
  example of every closed condition kind, every closed effect kind, every
  quest-kind reward allowlist, an exclusive flag group, an initial-true flag,
  both interaction events and all three interaction targets, and the
  supporting-cast dialogue state keys. The production slice corpus stays the
  slice's two quests; these fixtures are never admitted at runtime.

M1 authors the Hearthplain slice quest family under `content/quests/`; these
fixtures are not that corpus and stay test-only. Rules that need the full M1
corpus accept a `QuestCorpusExpectations` contract; without one only the local
invariants run.
