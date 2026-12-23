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
  discoveries, and interactions.

The production quest family stays empty in M0: `content/quests/version.json`
declares schema version 1 and there is no quest, cast, flag, dialogue,
discovery, or interaction corpus. Rules that need the full M1 corpus accept a
`QuestCorpusExpectations` contract; without one only the local invariants run.
