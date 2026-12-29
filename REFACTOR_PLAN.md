# Refactor backlog

Keep the modular monolith, SQLite, vanilla JS and one deployment. Work on one approved change at a time. Check [table rulings](docs/RULE_RULINGS.md) before changing gameplay.

1. Autosave and revisions. Use two browser contexts to cover simultaneous changes, focus, stale writes, pending saves and reconnects. Keep polling until recovery is proven.
2. Extract one sheet responsibility at a time, then tab navigation, dice and feature-specific API clients. Share mechanics only when behavior actually matches.
3. Separate ownership and judge administration, then WebSocket visibility and presence. Cover permissions in HTTP and multiplayer tests.
4. Share desktop/mobile generator workflows where appropriate. Add migration upgrade fixtures.

Reassess after each approval. Do not implement this entire list in one pass.
