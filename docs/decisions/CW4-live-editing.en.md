# CW4. Live collaborative editing: decision

Status: proposal, waiting for the owner's answers (section 6). Date: 2027-01-02. Related: CW1-CW3, CW6, AR16, T002. Russian: [CW4-live-editing.md](CW4-live-editing.md) (full comparison table, risks and plan).

## Context

The project source is DSL text (`source`, up to 200,000 characters; board up to 2 MB). The canvas is rendered from the text and canvas edits go back to the text, so one shared text model covers code and canvas. Saving is optimistic today: `rev` plus `409 rev_conflict`. Stack: Express 5, Sequelize, Postgres, no Redis, Render. Owner decision of 27 Dec 2026: CRDT like Figma, WebSocket over a shared pub/sub (AR16), paid services only with explicit permission, Postgres first (LISTEN/NOTIFY).

## Options

| Option                          | For                                                                                             | Against                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Yjs (MIT)                       | small client, CodeMirror/Monaco bindings, awareness (cursors), offline merge, dumb relay server | log and snapshots must be compacted; merged lines can break DSL syntax                                   |
| Automerge (MIT)                 | convenient JSON model, offline merge                                                            | heavier (wasm), fewer editor bindings, history grows                                                     |
| OT (ShareDB, MIT)               | mature                                                                                          | stateful server, weak offline, poor fit for sleeping or restarting Render Free, heavier Postgres backend |
| Last write wins plus block lock | simplest, no growth                                                                             | no same-line editing, no offline, does not meet the owner's decision                                     |

## Recommendation

1. Yjs: `Y.Text` for `source`, `Y.Map` for metadata. The canvas gets no separate model.
2. WebSocket `/collab/:projectId` in the existing Node process; token auth; Owner and Editor write, Commenter and Reader are read-only, enforced on the server.
3. Postgres tables: snapshot (`bytea`) and update log, compacted by snapshot; `ProjectVersion` is still produced from snapshots. NOTIFY carries only an update id (payload limit 8000 bytes); no sticky sessions.
4. Awareness for cursors and presence, memory only.
5. Fallback without WebSocket: the current `rev` flow plus the T002 conflict dialog.
6. Render Free sleeps and drops sockets, so live editing needs Starter; check current plans and prices before deciding.

## Plan (one PR per step)

1. Measurement only: bundle size and merge time for Yjs and Automerge (can be done in one PR).
2. Migrations and storage module (one PR).
3. WebSocket server with roles, limits, LISTEN/NOTIFY, fast-check convergence tests.
4. Client binding, offline (y-indexeddb), lazy load.
5. Presence and cursors.
6. Canvas highlights of elements edited by others.
7. Versions, rollback, audit log (CW6), fallback dialog.
8. Load run (AR18).

## Main risks

Merged edits can break syntax (show normal diagnostics); log growth (snapshot, limits); data leaks through the socket (role check per update, role by action tests); two sources of truth (REST save disabled for CRDT projects); client weight (lazy load, size budget); licences (MIT only for new dependencies, server stays AGPL-3.0).

## Questions for the owner

1. Confirm Yjs after the measurement.
2. Is a paid Render Starter allowed for sockets?
3. Participant limit per project: 3 on Free, 10 on paid?
4. When a merge breaks syntax, is the normal diagnostic enough or is a "restore last valid" button needed?
5. Long offline edits: always merge or ask first?
6. Does a Commenter see live edits or a snapshot every few seconds?
7. Keep the update log longer than snapshots for audit (CW6)?
