/**
 * Ablo schema for the `mike` project — the shared write contract for humans,
 * server actions, and the AI agent in this legal-os app. Mirrors the Supabase
 * tables in backend/schema.sql that get concurrently edited.
 *
 * The `mike` project was empty (no schema pushed) — this is its schema.
 * `backend/src/ablo/schema.ts` is kept identical (it's the contract both the
 * browser client and the backend agent-claim path type against).
 *
 * Reserved fields (id, createdAt, updatedAt, organizationId, createdBy) are
 * provided automatically by Ablo — do not redeclare them.
 */
import {
  agentsReject,
  coordination,
  defineSchema,
  humansOverwrite,
  model,
  relation,
  z,
} from "@abloatai/ablo/schema";

export const schema = defineSchema({
  // A matter/workspace grouping documents. Tenancy uses Ablo's default
  // row-local `organization_id` column, which the migration
  // (backend/migrations/20260714_ablo_reserved_columns.sql) adds to every table
  // and defaults to this app's single Ablo org. Per-user ACCESS is still
  // enforced at the app/DB layer (user_id + shared_with).
  projects: model({
    name: z.string(),
    visibility: z.enum(["private", "shared"]).default("private"),
    practice: z.string().optional(),
    cmNumber: z.string().optional(),
  }),

  // A logical document — the row an agent CLAIMS before a slow LLM edit so a
  // concurrent human edit can't clobber it. `status` is a free-form string to
  // stay compatible with the Supabase `documents.status` column on `ablo connect`.
  documents: model(
    {
      projectId: z.string().optional(),
      status: z.string().default("pending"),
      folderId: z.string().optional(),
    },
    {
      project: relation.belongsTo("projects", "projectId"),
    },
    {
      // Multiagent house rule: a human's edit always wins (never blocked); an
      // agent yields to a held claim or a stale snapshot. Enforced at the commit
      // chokepoint even on writes that don't manually take a claim.
      conflict: coordination(humansOverwrite(), agentsReject()),
    },
  ),

  // An immutable snapshot of a document's bytes; agent edits append a version.
  documentVersions: model(
    {
      documentId: z.string(),
      source: z
        .enum([
          "upload",
          "user_upload",
          "assistant_edit",
          "user_accept",
          "user_reject",
          "generated",
        ])
        .default("upload"),
      versionNumber: z.number().optional(),
      filename: z.string().optional(),
      fileType: z.string().optional(),
      sizeBytes: z.number().optional(),
      pageCount: z.number().optional(),
      storagePath: z.string().optional(),
      pdfStoragePath: z.string().optional(),
      deletedAt: z.date().optional(),
    },
    {
      document: relation.belongsTo("documents", "documentId"),
    },
  ),
});

export type AppSchema = typeof schema;
