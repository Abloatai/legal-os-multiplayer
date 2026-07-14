// Ablo connectivity smoke test — proves the key, the API, and session minting
// work against the active project, independent of schema/DB reconciliation.
//   Run from backend/:  npx tsx scripts/ablo-smoke.ts
import "dotenv/config";
import Ablo from "@abloatai/ablo";
import { schema } from "../src/ablo/schema";

async function main() {
    const apiKey = process.env.ABLO_API_KEY?.trim();
    console.log("1) ABLO_API_KEY present:", Boolean(apiKey), "prefix:", apiKey?.slice(0, 8));
    if (!apiKey) throw new Error("ABLO_API_KEY not set in backend/.env");

    const ablo = Ablo({ schema, apiKey, transport: "http" });

    // Session minting needs no schema/DB — pure account + API check.
    const session = await ablo.sessions.create({ user: { id: "smoke-test-user" } });
    console.log("2) session minted:", Boolean(session?.token), "expiresAt:", session?.expiresAt);

    // List replicated documents (scoped to the app org). This exercises the
    // real read path: rows written to Supabase and tailed off the WAL by Ablo.
    try {
        const rows = await ablo.documents.list({ type: "complete", limit: 5 });
        console.log("3) documents.list ok — replicated rows visible:", rows.length);
        if (rows[0]) {
            const r = rows[0] as Record<string, unknown>;
            console.log("   sample row keys:", Object.keys(r).join(", "));
            console.log("   sample { id, status, organizationId, createdBy }:", {
                id: r.id,
                status: r.status,
                organizationId: r.organizationId,
                createdBy: r.createdBy,
            });
        }
    } catch (e) {
        console.log("3) documents.list error:", (e as Error).message);
    }

    await ablo.dispose?.();
    console.log("\n✅ Ablo connectivity OK");
}

main().catch((e) => {
    console.error("\n❌ Ablo smoke test FAILED:", e?.message ?? e);
    process.exit(1);
});
