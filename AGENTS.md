## Shared localhost

- Use temporary databases and free ports for isolated tests. Leave the shared local credentials and data in place.
- After changes, serve the combined working tree on http://localhost:3000, including other agents' current work. Keep unrelated changes out of commits and production deployments.
- Check the listening process, checkout, and /health before restarting. Reuse a working watcher when possible. For a compiled server, build first, recheck the PID and project, and restart only the identified Freebooters process. Never kill by port alone.
- Verify /health and the changed behavior on port 3000 after handoff.
