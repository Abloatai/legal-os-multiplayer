-- 2026-07-14
-- Ablo adoption: add the reserved columns Ablo expects on every replicated
-- table (organization_id, created_by, and updated_at where missing) so the
-- `documents` / `document_versions` / `projects` tables can be tenant-scoped by
-- Ablo's default row-local `organization_id`.
--
-- Tenancy model: SINGLE-ORG. Every row's organization_id defaults to this app's
-- Ablo org (the `mike` project's org). Coordination/realtime fan out tenant-wide
-- (matching the reference app); per-user ACCESS stays enforced at the app/DB
-- layer via user_id + shared_with. created_by captures authorship (user_id).
--
-- Safe/additive: nullable or defaulted columns, no app code changes required —
-- the DEFAULT auto-populates organization_id on every insert. Idempotent.

-- The Ablo org that owns this project's rows (from `npx ablo status`).
-- Kept inline (not a setting) so the file is copy-paste runnable in the
-- Supabase SQL editor.

-- projects -----------------------------------------------------------------
alter table public.projects
  add column if not exists organization_id text not null
    default '5521c882-ac8d-455b-b0c5-ea6464dcd5ef';
alter table public.projects
  add column if not exists created_by text;
update public.projects set created_by = user_id where created_by is null;

-- documents ----------------------------------------------------------------
alter table public.documents
  add column if not exists organization_id text not null
    default '5521c882-ac8d-455b-b0c5-ea6464dcd5ef';
alter table public.documents
  add column if not exists created_by text;
update public.documents set created_by = user_id where created_by is null;

-- document_versions (also lacks updated_at) --------------------------------
alter table public.document_versions
  add column if not exists organization_id text not null
    default '5521c882-ac8d-455b-b0c5-ea6464dcd5ef';
alter table public.document_versions
  add column if not exists created_by text;
alter table public.document_versions
  add column if not exists updated_at timestamptz not null default now();
-- Backfill authorship + updated_at from the parent document / creation time.
update public.document_versions dv
  set created_by = d.user_id
  from public.documents d
  where dv.document_id = d.id and dv.created_by is null;
update public.document_versions
  set updated_at = created_at
  where updated_at is null;
