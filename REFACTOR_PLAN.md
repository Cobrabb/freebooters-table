# Refactor backlog

Keep the modular monolith, SQLite, vanilla JS and one deployment. Work on one approved change at a time. Check [table rulings](docs/RULE_RULINGS.md) before changing gameplay.

## Before the next live session

Keep player behavior stable. For Judge mobile, characterize tool switching, recent results, overlay dismissal and downloads at phone width. Extract one mobile-only UI responsibility at a time. Leave shared renderers, Markdown, Death Log, realtime and server behavior unchanged.

Other low-risk work is test-only. Reproduce concurrent edits in isolated browser contexts or exercise database upgrades on disposable SQLite fixtures.

## Reassess after the session

Triage player reports first and turn reproducible bugs into regression tests. These are candidates, not a release queue.

1. Autosave and revisions. Use two browser contexts to cover simultaneous changes, focus, stale writes, pending saves and reconnects. Keep polling until recovery is proven.
2. Extract one sheet responsibility at a time, then tab navigation, dice and feature-specific API clients. Share mechanics only when behavior actually matches.
3. Separate ownership and judge administration, then WebSocket visibility and presence. Cover permissions in HTTP and multiplayer tests.
4. Share desktop/mobile generator workflows only where behavior matches.
5. Before the next schema change, agree on migration versioning. Preserve historical migrations, test fresh installs and upgrades, and commit each new migration with its completion record in one transaction. Follow [backup safeguards](README.md#backups-and-migrations).
6. Interactive map. Move schema setup out of the router into versioned migrations, preserving existing location IDs and notes. Make the local vault path configurable.

Reassess after each approval. Do not implement this entire list in one pass.
