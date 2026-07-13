import { createServerSupabase } from "./supabase";
import {
    resolveModel,
    DEFAULT_TITLE_MODEL,
    DEFAULT_TABULAR_MODEL,
    OPENAI_LOW_MODELS,
    OPENAI_MID_MODELS,
    CLAUDE_MID_MODELS,
    type UserApiKeys,
} from "./llm";
import { getUserApiKeys as getStoredUserApiKeys } from "./userApiKeys";

export type UserModelSettings = {
    title_model: string;
    tabular_model: string;
    legal_research_us: boolean;
    api_keys: UserApiKeys;
};

// True when an env var holds a real key rather than a `.env.example`
// placeholder (e.g. `your-gemini-key`). Prevents falling back to a provider
// whose env key was never filled in.
function envKeyUsable(name: string): boolean {
    const value = process.env[name]?.trim();
    return !!value && !value.toLowerCase().startsWith("your-");
}

// Title generation is a lightweight task — always routed to the cheapest model
// of whichever provider is available. Prefers per-user keys, then falls back to
// whichever provider is actually configured in the environment, in the order
// Gemini → OpenAI → Claude.
function resolveTitleModel(apiKeys: UserApiKeys): string {
    if (apiKeys.gemini?.trim()) return DEFAULT_TITLE_MODEL;
    if (apiKeys.openai?.trim()) return OPENAI_LOW_MODELS[0];
    if (apiKeys.claude?.trim()) return "claude-haiku-4-5";
    if (envKeyUsable("GEMINI_API_KEY")) return DEFAULT_TITLE_MODEL;
    if (envKeyUsable("OPENAI_API_KEY")) return OPENAI_LOW_MODELS[0];
    if (envKeyUsable("ANTHROPIC_API_KEY")) return "claude-haiku-4-5";
    return DEFAULT_TITLE_MODEL;
}

// Tabular review default — same provider-availability logic as title, using
// each provider's mid tier.
function resolveTabularModel(apiKeys: UserApiKeys): string {
    if (apiKeys.gemini?.trim()) return DEFAULT_TABULAR_MODEL;
    if (apiKeys.openai?.trim()) return OPENAI_MID_MODELS[0];
    if (apiKeys.claude?.trim()) return CLAUDE_MID_MODELS[0];
    if (envKeyUsable("GEMINI_API_KEY")) return DEFAULT_TABULAR_MODEL;
    if (envKeyUsable("OPENAI_API_KEY")) return OPENAI_MID_MODELS[0];
    if (envKeyUsable("ANTHROPIC_API_KEY")) return CLAUDE_MID_MODELS[0];
    return DEFAULT_TABULAR_MODEL;
}

export async function getUserModelSettings(
    userId: string,
    db?: ReturnType<typeof createServerSupabase>,
): Promise<UserModelSettings> {
    const client = db ?? createServerSupabase();
    const { data } = await client
        .from("user_profiles")
        .select("title_model, tabular_model, legal_research_us")
        .eq("user_id", userId)
        .single();
    const api_keys = await getStoredUserApiKeys(userId, client);

    return {
        title_model: resolveModel(data?.title_model, resolveTitleModel(api_keys)),
        tabular_model: resolveModel(data?.tabular_model, resolveTabularModel(api_keys)),
        legal_research_us:
            (data as { legal_research_us?: boolean | null } | null)
                ?.legal_research_us !== false,
        api_keys,
    };
}

export async function getUserApiKeys(
    userId: string,
    db?: ReturnType<typeof createServerSupabase>,
): Promise<UserApiKeys> {
    const client = db ?? createServerSupabase();
    return getStoredUserApiKeys(userId, client);
}
