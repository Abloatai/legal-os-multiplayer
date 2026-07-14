import Ablo from "@abloatai/ablo";
import { schema } from "./schema";
import "./register";
import { supabase } from "@/app/lib/supabase";

const API_BASE =
    process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001";

// The browser client holds NO secret. On connect (and on every refresh before
// expiry) the SDK calls this resolver, which exchanges the signed-in user's
// Supabase access token at the backend /ablo-session route for a short-lived,
// org-scoped Ablo session token. Returning null keeps the client dormant —
// when the user is signed out, or before Ablo is configured (backend replies
// 503), nothing connects and the app is unaffected.
async function resolveAbloToken(): Promise<string | null> {
    const {
        data: { session },
    } = await supabase.auth.getSession();
    const accessToken = session?.access_token;
    if (!accessToken) return null;

    try {
        const res = await fetch(`${API_BASE}/ablo-session`, {
            method: "POST",
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) return null; // 401 signed out · 503 Ablo not configured
        const { token } = (await res.json()) as { token?: string };
        return token ?? null;
    } catch {
        return null;
    }
}

// Built once at module scope — a new instance per render would tear down the
// socket. Pass this instance to <AbloProvider>.
export const ablo = Ablo({ schema, authEndpoint: resolveAbloToken });
