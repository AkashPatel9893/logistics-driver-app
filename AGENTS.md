# Notes for AI agents and contributors

[README.md](README.md) is the one doc for this app. Read it before changing login, sign-up,
registration, fleet setup or wallet, and update it when a flow changes. Backend needs go in
[../BACKEND_TODO.md](../BACKEND_TODO.md); never change the backend.

## Mandatory Checkpoint Logging (`./checkpoint.md`)

Every agent, subagent, or API working in this repository **MUST** maintain repo context in
[checkpoint.md](./checkpoint.md):

- **Read first:** Check `./checkpoint.md` before starting work for recent `logistics-driver-app` context, KYC/payment changes, and open blockers.
- **Always log your work:** Before finishing, pausing, or handing off, append a new entry (`CP-YYYYMMDD-NNN`) at the bottom of `./checkpoint.md` (summary, files touched, API/contract impact, verification run, handoff notes).
- **Strict append-only — never edit others' work:** Always **add** a new entry at the bottom. **NEVER edit, rewrite, reorder, or delete** any entry not authored by you in the same session (to follow up on or supersede another agent's entry, append a new entry referencing `Follows up on: CP-...`).
- **No secrets or PII** in `./checkpoint.md`.
