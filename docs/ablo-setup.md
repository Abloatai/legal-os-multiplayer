# Ablo integration — setup & handoff

[Ablo](https://github.com/Abloatai/ablo) is the collaboration layer that lets
people and the AI agent edit the same documents without clobbering each other.
This repo is already **wired**; the remaining steps are the interactive account
+ database steps that must be run by a human (they need a browser and Postgres
replication access).

## What's already wired in the code

| Piece | Location | What it does |
| --- | --- | --- |
| Shared schema | `frontend/src/ablo/schema.ts` + `backend/src/ablo/schema.ts` | Models `projects`, `documents`, `documentVersions` mirroring `backend/schema.sql`. **Keep both copies identical** — it's the write contract. |
| Type binding | `*/src/ablo/register.ts` | Declaration-merges the schema into the SDK so `ablo.<model>` is fully typed. |
| Backend client | `backend/src/ablo/index.ts` | Server-only client holding `ABLO_API_KEY`. Exposes `sync`, `abloEnabled`, and `withDocumentClaim()`. Null/no-op when the key is unset. |
| Session route | `backend/src/routes/ablo.ts` → `POST /ablo-session` | Verifies the Supabase user (`requireAuth`) and mints a short-lived, org-scoped Ablo token. `ABLO_API_KEY` never leaves the server. |
| Browser client | `frontend/src/ablo/client.ts` | Exchanges the Supabase access token at `/ablo-session` for the Ablo token (async `authEndpoint` resolver). No key in the browser. |
| Provider | `frontend/src/app/components/providers.tsx` | `<AbloProvider>` mounted with `fallback="passthrough"`, so an unconfigured Ablo never blocks the UI. |
| Agent claims | `backend/src/lib/chat/tools/documentOps.ts` → `runEditDocument` | Wraps the agent's read→edit→write in `withDocumentClaim()` so a concurrent human save serializes instead of clobbering. |

**Fail-safe:** everything is additive. If `ABLO_API_KEY` is unset (or still a
`your-…`/`sk_test_your-…` placeholder), the backend client is `null`, claims are
skipped, and `/ablo-session` returns `503` — the app behaves exactly as before.

## Interactive steps to go live (run these yourself)

All CLI commands run from **`frontend/`** (that's where `ablo/schema.ts` and
`.env.local` live).

1. **Log in / get a key** (once). A `sk_test_` key was already minted into
   `frontend/.env.local` by `npx ablo init`, and the same key was copied into
   `backend/.env`. If you need to (re)mint:
   ```bash
   cd frontend && npx ablo login
   ```
   Then make sure `backend/.env` has the same `ABLO_API_KEY` (the backend server
   is what mints sessions and holds claims).

2. **Push the schema** — nothing works until the server has your schema:
   ```bash
   cd frontend && npx ablo push --schema src/ablo/schema.ts
   ```
   The `--schema src/ablo/schema.ts` flag is required: the CLI defaults to
   `ablo/schema.ts`, but the schema lives under `src/ablo/` so the app can import
   it as `@/ablo/schema`. Other schema-aware commands (`connect`, `dev`) take the
   same flag. Re-run after any change to `schema.ts` (then copy the change into
   `backend/src/ablo/schema.ts` to keep them identical).

3. **Connect your Supabase Postgres** via logical replication (production data
   path — Ablo tails the WAL; your app keeps owning writes):
   ```bash
   cd frontend
   npx ablo connect            # prints the one-time setup SQL (publication + ablo_replicator role)
   npx ablo connect --check    # validates wal_level / publication / role / replica identity
   npx ablo connect --register # tells Ablo to start replicating
   ```
   `npx ablo connect` prints SQL to run in the **Supabase SQL editor** (which
   runs as `postgres`). It creates two things: a publication
   (`ablo_publication`; scope it with `--tables documents,document_versions,projects`)
   and a dedicated least-privilege role
   (`CREATE ROLE "ablo_replicator" WITH REPLICATION LOGIN PASSWORD '…'` + `GRANT SELECT`).

   - **`DATABASE_URL` must use that `ablo_replicator` role**, NOT Supabase's
     default `postgres`/owner connection string — the owner role is rejected
     (`database_role_cannot_enforce_rls`) because Ablo enforces RLS. (This is
     `ablo connect`'s replication role; `ablo migrate` is a different path, for
     when Ablo owns its own tables — not this app.)
   - **WAL:** Supabase already runs with `wal_level = logical` by default (needed
     for Realtime/read replicas), and you can't `ALTER SYSTEM`/restart a managed
     instance — so skip Ablo's "enable logical decoding" step and let
     `--check` confirm it's already `logical`.
   - If `CREATE ROLE … WITH REPLICATION` is refused by Supabase on privileges,
     that's the signal to use the Data Source endpoint fallback instead of
     direct logical replication.
   - `REPLICA IDENTITY` is satisfied — every table has an `id uuid primary key`.
   - Ablo marks the logical-replication runtime as **Preview**.

4. **Run both apps** and edit the same document from two tabs (or have the agent
   edit while you edit) — changes fan out live, and the agent's in-progress edit
   is visible via `ablo.documents.claim.state({ id })`.

## Next refinements (optional, not yet wired)

- **Project-scoped sync groups.** `POST /ablo-session` currently mints a session
  with full authority within the user's org. To scope the browser to only the
  projects a user can see, add per-model `syncGroupFormat` + `identityRoles` to
  `schema.ts` and pass `syncGroups` in `sessions.create(...)`
  (`backend/src/routes/ablo.ts`). See the Ablo `identity` doc.
- **Human-side claims.** The agent edit path claims documents; for full mutual
  exclusion, have the frontend document-save path claim too (or write through
  `ablo.documentVersions.create(...)`), so a human save also waits on an active
  agent claim.
- **Column mapping.** Ablo's free `id/createdAt/updatedAt/organizationId/createdBy`
  fields map onto the snake_case Supabase columns during `ablo connect`. Verify
  with `npx ablo connect --check` and adjust the schema field set if a column
  doesn't line up.

## Secret hygiene

`ABLO_API_KEY` is a server secret. It lives only in gitignored env files
(`backend/.env`, `frontend/.env.local`) and is never sent to the browser (the
browser only ever holds a minted, minutes-long session token). Never commit it.
