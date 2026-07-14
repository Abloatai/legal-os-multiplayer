import { Router } from "express";
import { requireAuth } from "../middleware/auth";
import { sync, abloEnabled } from "../ablo";
import { safeErrorLog } from "../lib/safeError";

export const abloRouter = Router();

// POST /ablo-session
// Mints a short-lived Ablo session token for the signed-in user's browser. The
// browser never holds ABLO_API_KEY — it exchanges its Supabase access token
// (verified by requireAuth) for this scoped, minutes-long token. The frontend's
// AbloProvider authEndpoint resolver calls this and re-mints before expiry.
abloRouter.post("/", requireAuth, async (req, res) => {
    if (!abloEnabled || !sync) {
        // Ablo not configured yet (no ABLO_API_KEY). Tell the client cleanly so
        // the provider can stay dormant instead of erroring in a retry loop.
        return void res.status(503).json({ detail: "Ablo is not configured." });
    }

    const userId = res.locals.userId as string;

    try {
        // A user session has full data authority within its org. To narrow the
        // browser to only the projects a user can see, configure per-model
        // syncGroupFormat + identityRoles in ablo/schema.ts and pass
        // `syncGroups` here (see docs/ablo-setup.md → "Sync groups").
        const { token, expiresAt } = await sync.sessions.create({
            user: { id: userId },
        });
        res.json({ token, expiresAt });
    } catch (err) {
        console.error("[ablo-session]", safeErrorLog(err));
        res.status(500).json({ detail: "Failed to mint Ablo session." });
    }
});
