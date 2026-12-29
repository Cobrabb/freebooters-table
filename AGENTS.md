## Shared localhost

- Use temporary databases and free ports for isolated tests. Leave the shared local credentials and data in place.
- After changes, serve the combined working tree on http://localhost:3000, including other agents' current work. Keep unrelated changes out of commits and production deployments.
- Check the listening process, checkout, and /health before restarting. Reuse a working watcher when possible. For a compiled server, build first, recheck the PID and project, and restart only the identified Freebooters process. Never kill by port alone.
- Verify /health and the changed behavior on port 3000 after handoff.

## Session cleanup

- Keep temporary checkouts, test databases, screenshots and diagnostic logs in a unique OS temp directory. Capture output in memory when practical. Never copy a review checkout into data/.
- Record the PIDs, paths and ports you create. In finally blocks stop only your own verified test processes, close database handles and remove only your own temporary files. Check for leftovers before handoff. Report anything still running. Preserve the shared watcher and launcher logs.
- Use the README backup commands. Keep disposable pulls in data/backups/scratch and recovery snapshots under data/backups. Never create root backup folders. Check for an identical local snapshot before keeping another. Always honor mandatory pre-merge backups.
- Review archived snapshots after 30 days. Expire only with maintainer approval and verified recovery coverage. Keep SQLite files and their sidecars together. Never prune production snapshots automatically.
- Report results in chat. Create audit files, handoffs or session logs only on request. Keep the backlog limited to unfinished work. Update existing docs when facts change and preserve attribution and table rulings.

## Pull requests and merge approval

- For changes to tracked files or new project files intended for GitHub, commit only the task's changes on a dedicated branch, push that branch and open or update a GitHub PR against main. Include documentation and agent rule changes. Keep local data, secrets and unrelated work out of the PR.
- Share the PR link, checks and limitations in chat. If opening the PR fails, report the blocker. Never push directly to main.
- Leave the PR open for Jacob to merge himself. An agent may merge only after Jacob explicitly approves that specific PR for merge in chat. Opening a PR, passing checks and GitHub reviews alone do not authorize a merge. Do not enable auto-merge or bypass required checks. Reconfirm approval if the scope changes.

## Development

- Check Git status and history first. Preserve other work, local launchers, credentials, backups, Cursor branches and codex/production-baseline at 7f4b50f. Start refactor branches from the approved checkpoint. Deploy manually or change live data only on explicit instruction. Merging to main triggers deployment. Follow README migration safeguards. Local Fly notes live in ignored data/LOCAL_FLY.md.
- For refactors, characterize behavior before editing. Use temporary SQLite and isolated browser contexts. Run npm.cmd run check for application changes. Preserve assertions and historical migrations. Report checks, limitations and available usage percentages at handoff.
- For gameplay, consult docs/RULE_RULINGS.md. Trace UI, server, storage and tests. Search the local rules index and verify relevant wording and tables in the PDFs. Keep books and local paths private. Cite title, edition, section and pages in chat. Distinguish printed rules, table decisions, conflicts and unverified conventions. Flag discrepancies and preserve disputed behavior pending maintainer approval.
