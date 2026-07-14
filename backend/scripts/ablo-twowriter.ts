// Two-writer coordination test against mike: a human creates + claims a document,
// an agent session tries to write while the claim is held (should be rejected by
// the coordination(humansOverwrite, agentsReject) policy), then the human writes.
//   Run from backend/:  npx tsx scripts/ablo-twowriter.ts
import "dotenv/config";
import Ablo from "@abloatai/ablo";
import { schema } from "../src/ablo/schema";

const log = (n: string, v: unknown) => console.log(n, v);

async function main() {
    const apiKey = process.env.ABLO_API_KEY?.trim();
    if (!apiKey) throw new Error("ABLO_API_KEY not set");

    const human = Ablo({ schema, apiKey, transport: "http" });

    // 1. Human creates a document.
    let id: string;
    try {
        const created = await human.documents.create({
            data: { status: "pending" },
            wait: "confirmed",
        });
        id = created.id;
        log("1) created document id:", id);
    } catch (e) {
        log("1) create FAILED:", (e as Error).message);
        return;
    }

    // 2. Human claims it.
    try {
        const claim = await human.documents.claim({ id, reason: "editing" });
        log("2) human holds claim on:", claim.target?.id ?? id);

        // 3. Agent session attempts a write while the human holds the claim.
        const agentSession = await human.sessions.create({
            agent: { id: "agent:test-writer" },
            can: { documents: ["update"] },
        });
        const agent = Ablo({ schema, apiKey: agentSession.token, transport: "http" });
        try {
            await agent.documents.update({
                id,
                data: { status: "agent-touched" },
                wait: "confirmed",
            });
            log("3) agent write UNEXPECTEDLY SUCCEEDED (policy should reject)", "");
        } catch (e) {
            log("3) agent write correctly rejected:", (e as Error).message);
        }

        // 4. Human writes + releases.
        await human.documents.update({
            id,
            data: { status: "ready" },
            claim,
            wait: "confirmed",
        });
        await claim.release();
        log("4) human write committed + claim released", "");
    } catch (e) {
        log("2-4) claim/coordination FAILED:", (e as Error).message);
    }

    await human.dispose?.();
    console.log("\n✅ two-writer test complete");
}

main().catch((e) => {
    console.error("\n❌ FAILED:", e?.message ?? e);
    process.exit(1);
});
