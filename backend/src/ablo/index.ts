import Ablo from "@abloatai/ablo";
import { schema } from "./schema";
import "./register";

// SERVER-ONLY Ablo client. It holds the `sk_`/ABLO_API_KEY and must never be
// bundled into the browser. Two server callers use it:
//   1. POST /ablo-session (routes/ablo.ts) — mints short-lived browser tokens.
//   2. The agent document-edit path (chat/tools/documentOps.ts) — claims a
//      document row before a slow LLM edit so concurrent human/agent writes
//      serialize instead of clobbering.
//
// If ABLO_API_KEY is unset (e.g. before `npx ablo login`/`push`), the client is
// left null and Ablo coordination is skipped — the app still writes to Supabase
// as before. This keeps Ablo strictly additive until it's configured.
const apiKey = process.env.ABLO_API_KEY?.trim();

export const abloEnabled = Boolean(apiKey && !apiKey.startsWith("your-"));

// `transport: 'http'` is the stateless client for server-side actors (agents,
// workers, serverless handlers): identity rides the bearer sk_ credential and no
// socket is opened. The default 'websocket' transport expects an established
// participant session, so schema/claim ops with just the key fail
// `auth_no_credentials`. The backend only mints sessions and holds agent claims,
// so HTTP is the right fit.
export const sync = abloEnabled
  ? Ablo({ schema, apiKey, transport: "http" })
  : null;

export type Sync = NonNullable<typeof sync>;

// Max time to wait to acquire a document claim before proceeding uncoordinated.
// Bounds the case where Ablo has a key but the DB isn't connected yet (pre
// `npx ablo connect`), or the row genuinely isn't synced — so agent edits can
// never hang on Ablo setup state. Raise it once replication is live if you want
// edits to actually queue behind a human's held claim.
const CLAIM_ACQUIRE_TIMEOUT_MS = 4000;

// Run `fn` while holding an Ablo claim on a document row, so a concurrent human
// save or a second agent edit serializes behind it instead of clobbering the
// bytes. Degrades gracefully — if Ablo isn't configured, the claim errors, or
// it can't be acquired within CLAIM_ACQUIRE_TIMEOUT_MS, `fn` just runs
// uncoordinated. Document edits never break (or hang) on Ablo's state.
export async function withDocumentClaim<T>(
  documentId: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!sync) return fn();

  type DocClaim = Awaited<ReturnType<Sync["documents"]["claim"]>>;
  // Waits in a fair queue if a human/agent already holds the row, then re-reads
  // — so `fn` acts on the current bytes, never a stale snapshot.
  const claimPromise: Promise<DocClaim | null> = sync.documents
    .claim({ id: documentId, reason: "assistant_edit" })
    .catch(() => null);

  const claim = await Promise.race([
    claimPromise,
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), CLAIM_ACQUIRE_TIMEOUT_MS),
    ),
  ]);

  if (!claim) {
    // Timed out or failed. Don't block the edit — but if the claim resolves
    // later, release it so we don't leak a lease.
    void claimPromise.then((c) => c?.release().catch(() => {}));
    return fn();
  }

  try {
    return await fn();
  } finally {
    await claim.release().catch(() => {});
  }
}
