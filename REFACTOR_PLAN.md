# Freebooters Table refactor handoff

Start here in a fresh chat. Read only the relevant implementation, tests and rule excerpts. Check git status and history first. Keep this document current after each cycle.

## Purpose and sources

Make each gameplay operation easy for the maintainer to locate, understand and test. Preserve Freebooters on the Frontier 2e playtest behavior. The purpose is to support more complex features and make bugs easier to diagnose. File length is not a target. Keep the modular monolith, SQLite, vanilla JS and one deployment.

- Local searchable [rules index](data/rules/INDEX.md) contains five Core books and four class playbooks. It is intentionally ignored by Git and Docker. On another machine it must be regenerated from the maintainer's PDFs. Never publish the books or copy them into public assets.
- The local index links to source PDFs. Headings count PDF pages, including covers.
- Class moves and class-specific costs come from the playbooks. Magic-User PDF page 2 describes Power and Thaumaturge. Power starts full each cast. Allocations and casting bonuses are per spell. The maintainer uses the sheet's current field for temporary penalties only. Keep the move, never persist bonus Power above the cap. Level-up refill is existing behavior.
- Shared formulas live in public/class-resources.js with TS declarations alongside it. Sheet input handling belongs in public/sheet.js. Server normalization lives in src/characters/document.ts. Historical migrations describe older data and should not be rewritten to follow live formulas.

## Rules review for every cycle

Maintainer ruling. Use the 2019 rules wherever the 2023 reference conflicts. Consult the later reference for compatible clarifications only.

Before writing tests, trace the behavior being changed through the UI, server, saved data and tests. List the gameplay assumptions in scope, especially exceptions, caps, bonuses and timing. Cross-reference each assumption against the relevant class playbook, Basic Rules and applicable reference or supplement. Search the local Markdown, then verify wording, tables and symbols in the original PDF. Do not commit book text or local paths.

Record each finding in the review report with the following details.

- Describe the observed behavior and point to the implementing file and function.
- Give the source title, version or date when known, PDF page, printed page when available and move, section or table name. Paraphrase the supporting rule. Identify explicit table rulings separately.
- Classify the behavior as supported, a confirmed table ruling, conflicting, or unverified. List missing sources and edition disagreements. A passing test documents behavior but cannot establish a game rule.
- Call out unsupported exceptions and possible AI inventions under **Rules discrepancies**. Explain the practical effect and options, and ask the maintainer to decide before changing disputed gameplay. Missing evidence alone does not prove a mistake or AI authorship. Preserve current behavior until a correction is authorized.
- If no discrepancies were found, say what was checked. For infrastructure-only work, explain why no gameplay rule applies. Carry unresolved decisions into this handoff.

Example from the Magic-User playbook, PDF page 2, Power and Thaumaturge ? a casting bonus applies to that spell. The former persistent above-cap exception was unsupported. The maintainer confirmed the sheet records temporary penalties only.

## Local workflow

1. Start a new codex/NN-topic branch from the latest approved commit on origin/main after a release, or the last approved local checkpoint between releases. Keep codex/production-baseline at 7f4b50f. Leave Cursor branches, existing backups, .env and local launcher scripts alone. No push, merge, deployment or live DB work without the maintainer's instruction.
2. Complete the rules review above. Characterize one responsibility with tests before editing. Use Node assertions, real temporary SQLite for persistence, and Playwright with isolated browser contexts. Run against the old code first. Distinguish bugs from intentional behavior. Do not weaken assertions to obtain a pass.
3. Make a limited change. Keep commits local and scoped. Run npm.cmd run check (Node tests, build and Edge on Windows). npm.cmd test runs just the Node suite. If Node is missing in PowerShell, prepend "$HOME\AppData\Local\nvm\v22.12.0" to the process PATH. Playwright uses 127.0.0.1 port 43127. Use the normal desktop environment if the sandbox prevents Edge from launching.
4. Provide a separate loopback review build on a free port with a disposable database and fresh secret. Keep sample data fictional. Verify health, actual DB path and UI. Include the rules findings above. Give the URL, demo PINs, concrete checks, test outcomes, limitations and current five-hour and weekly quota percentages. Skip detailed tokens unless requested. Stop for human review. Update this handoff.
5. Production pushes to main trigger Fly deployment. Follow README backup instructions if later authorized to merge a migration. No hand migration on Fly.

## First release

- Character creation, inheritance and session completion now commit together. Regression tests cover rollback, retry and competing claims.
- Shared ability modifiers, resource maxima, spell limits and cap logic. Casting bonuses do not persist on the sheet.
- The release baseline has 35 Node results and 5 Edge scenarios. The maintainer moved edit auditing ahead of equipment.

## Diagnostic edit log - local review

- The maintainer approved discarding the old audit table. Schema 19 replaces the legacy log once and removes session IP and user agent columns. Back up before deployment. See README for rollback and retained fields. No live database work or deployment.
- One diagnostic entry per meaningful character, note or shop change. No history interface, generic undo, dice persistence or whiteboard tracking. Normal Judge Restore and Death Log remain. No gameplay rules changed or disputed in this infrastructure cycle.
- Contract tests passed before and after the change. Full check passed with 36 Node results and 6 Edge scenarios. Upgrade tests cover legacy rows, session preservation and restart.
- Disposable SQLite benchmark with 500 silver edits, 250 edits to a 4 KiB note body, 250 inventory updates, two creates and one deletion. Sessions changed every ten saves. SQLite dbstat measured 948 KiB including 20 KiB of indexes before and 236 KiB without secondary indexes after. Workloads dominated by rapid small changes can grow faster than the old grouped history.
- Approved and merged in PR #98. Equipment is next.

## Armor calculation - approved and merged locally (096e957)

- Shared public/armor.js between sheet refreshDerived and server mergeDocument. Chargen gearItemWithArmor still uses the server catalog. Notes retain their separate inventory and carried weight. New Node and Edge checks passed before extraction, including a tag edit, SQLite save and reopen. Full check passed afterward with 36 Node results and 7 Edge scenarios.
- Supported values. Basic Rules (2019-03-13), PDF 9 right, Marketplace, Armor & Shields and Play Reference (2023-08-28), PDF 14, printed 12, Armor & Shields agree on leather 1, scale and chain 2, splint 3, plate 4 and either shield +1. All four undated class playbooks show Armor on PDF 1. No printed number identified for the Basic Rules spread or playbooks.

**Rules discrepancies**

- Edition conflict. The catalog keeps Basic Rules tags. The later reference adds worn and hand requirements, uses unwieldy instead of awkward and changes prices. Resolved in favor of 2019.
- The previous inventory total stacked spare items. The maintainer resolved this with the equipment ruling below.
- Fighter playbook PDF 2 supports Second Skin (+1 while wearing armor), No Guts, No Glory (optional temporary +1 until incapacitated) and Shieldbearer (spend 1 mettle to replace shield protection with 1d6 for one attack). The gear total omits these effects and can understate active protection. Decide whether to keep manual adjudication or automate conditional bonuses separately. Move effects remain manual.

## Equipped armor - approved and merged locally (47a6b1b)

- Confirmed table ruling. Only one armor and one shield contribute at once. Gear weight still counts every row. Character mergeDocument and the sheet share public/armor.js. Notes are unchanged.
- Numeric armor tags enable Equipped? on a row. A shield or buckler name indicates a shield, armor or chainmail indicates body armor, otherwise a leading plus on the first armor stat indicates a shield. These are application conventions based on the 2019 Marketplace, not extra game rules.
- Legacy and new rows default to the first eligible item per vacant slot. Explicit choices win, including saved unchecked rows. Removing an equipped item leaves existing spares unchecked. No migration. Changing viewport size keeps the character sheet mounted to preserve pending saves.
- Full check passed with 36 Node results and 7 Edge scenarios. Covered conflicting flags, switching both slots, clearing armor, unchanged weight, resizing during autosave and reopening from disposable SQLite.

## Judge item settings - local review

- For older possessions, the Judge can override automatic classification using the star beside it. Choose Not equippable, Armor or Shield. A blank value uses numeric tag totals. An explicit integer replaces the tag total, including zero. Automatic removes the override.
- This is a table control for custom gear. The 2019 Marketplace defaults, one-per-slot ruling, manual Fighter effects, weight, notes and shop catalog are unchanged. No new rules discrepancies. The override is not a printed item value.
- Character store authorizeGear keeps saved settings by item ID across player edits and row removal. Players still control ordinary inventory, tags and equipping. Deleting and recreating a row creates a new item.
- Full check passed with 36 Node results and 8 Edge scenarios including mobile-width settings, reopen, reset, duplicate IDs and player permissions. No schema change.

## Property-based armor for new items - local review

- New possessions use explicit equipment type and value. Generated gear and seeded shops use the 2019 Marketplace catalog. Fine leather and battered or heirloom shields use the corresponding standard base values by convention. Old shop listings without settings use the catalog name, otherwise default to not equippable. Check custom listings with the Judge star before purchase.
- New manual rows default to not equippable. The Judge can set character or shop properties. Blank values on new equipment count as zero. Tags remain descriptive. Existing character possessions retain tag fallback where previously applicable. No migration.
- Only legacy armor uses character gear tags for gameplay. Creature quantity tags are independent. No new rules discrepancy. Full check passed with 36 Node results and 9 Edge scenarios, including conflicting tags, editing listings, player purchases and legacy saves.

## Equipment and load - approved and merged locally

- Supported by Fighter, Cleric, Thief and Magic-User playbooks (undated, PDF 1, Capacity) and Basic Rules (2019-03-13, PDF 4 and 6, creation steps 6 and 12-13). public/load.js classLoadBase and applyCarryCapacity use 10/8/6/4 respectively plus current STR modifier. The sheet and mergeDocument recalculate after temporary score changes. carriedWeight counts each listed row once, including unequipped gear, independent of uses.
- Existing app conventions, unverified as game rules. Unknown classes retain a numeric manual base. Notes use only manual capacity in mergeNoteDocument and public/notes.js. No migration.
- Rules discrepancies. Shoulder Burden in Basic Rules PDF 15 and Play Reference (2023-08-28, PDF 6, printed 4) prohibits more than twice capacity. All four playbooks instead describe slow, clumsy movement. Both approaches impose -1 ongoing above capacity through twice capacity. The app displays totals and leaves penalties and limits to the table. Maintainer ruling: do not enforce a capacity cap. Item weights have a minimum of zero across characters, notes and shops. Fractional weights remain valid. Existing negatives count as zero without a bulk migration.
- Baseline and refactored checks covered temporary STR, reopening, manual capacity, gear and notes. Full check passed with 37 Node results and 9 Edge scenarios.

## Death and restoration - local review

- Character store markCharacterDead and restoreDeadCharacter now include the log write in the tracked SQLite transaction. Routes broadcast after commit. Stale revisions still conflict. A repeated death with no revision used to advance the revision and duplicate the log. It now returns 400 dead. Restore still removes only the latest entry. No historical cleanup or migration.
- Rules discrepancies. None in scope. Judge mistake correction, retry handling and log consistency are app operations. No printed move, death trigger, stash formula or inheritance eligibility changed.
- Edge reproduced the duplicate before the fix. Afterward 37 Node results and 10 Edge scenarios passed, including forced insert/delete failures, reopen, stale Restore and realtime log refresh.

## Next cycles in suggested order

3. Autosave and revisions. Use two browser contexts to cover simultaneous changes, focus, stale writes, pending saves and reconnects. Keep polling until recovery is proven.
4. Extract one sheet responsibility at a time, then tab navigation, dice and feature-specific API clients. Share mechanics only when behavior actually matches.
5. Separate ownership and judge administration, then WebSocket visibility and presence. Cover permissions in HTTP and multiplayer tests.
6. Share desktop/mobile generator workflows where appropriate. Add migration upgrade fixtures and consider CI gates separately.

Reassess after each approval. Do not implement this entire list in one pass.
