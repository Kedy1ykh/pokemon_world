# Quest and dialogue schema worked fixtures

These files are **worked schema examples** for [Quest and dialogue data schema and authoring tooling](https://github.com/Kedy1ykh/pokemon_world/issues/42). They prove the shape of the model in [20-quest-dialogue-schema.md](https://github.com/Kedy1ykh/pokemon_world/blob/main/research/20-quest-dialogue-schema.md); they are not the implementation content corpus.

Included:

- `side.orchard-second-harvest.json` — Request, two beats, one objective per beat, counted `(0/3)` objective, money and item reward.
- `side.lantern-in-the-flower-glade.json` — Mystery, environmental lead, lore journal discovery, encounter-assist flag.
- `side.siding-signal.json` — Site trial, mini-boss block, local world-change flags.
- `legendary.articuno.json` — Legendary/Mythical quest, four beats, signature beat, two independent leads, Galarian form-choice exclusive group, unique-encounter block at level 36.
- `main.unfinished-bargain.chapter-1.json` — the main quest's first chapter beat, as a fragment; chapters 2–5 and the epilogue remain with the main-quest content.
- `flags.registry.json` — excerpt of the declared flags used by the examples, including exclusive groups.
- `interactions.sample.json` — excerpt of lead and object interactions demonstrating discovery, triggers, and world flags.
- `discoveries.sample.json` — the lore journal discovery rewarded by the Mystery.

Omitted from these examples, because they are implementation content or code-owned registries: the full cast registry and dialogue scripts, handler registrations, final prose and dialogue, physical placement/spawn anchors, the rest of the content corpus, and the validator/runtime code. Handler IDs in the fixture JSON are illustrative placeholders, and cast IDs in the interaction sample are roster IDs or illustrative one-offs.

The main-quest chapter fragment refers to `main.unfinished-bargain`, whose full six-beat record (five chapters + epilogue) is authored later; the Hearthmark interaction in the interaction sample is its opening lead.
