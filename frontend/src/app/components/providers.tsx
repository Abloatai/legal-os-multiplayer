"use client";

import { Suspense } from "react";
import { AbloProvider } from "@abloatai/ablo/react";
import { AuthProvider } from "@/app/contexts/AuthContext";
import { UserProfileProvider } from "@/app/contexts/UserProfileContext";
import { MfaLoginGate } from "@/app/components/shared/MfaLoginGate";
import { ablo } from "@/ablo/client";

export function Providers({ children }: { children: React.ReactNode }) {
    return (
        <AuthProvider>
            <UserProfileProvider>
                <Suspense fallback={<ProviderLoader />}>
                    <MfaLoginGate>
                        {/* `fallback="passthrough"` renders the app immediately
                            instead of blocking on Ablo's first bootstrap, so an
                            unconfigured or offline Ablo never gates the UI. */}
                        <AbloProvider
                            client={ablo}
                            fallback="passthrough"
                            onError={(err) =>
                                console.warn("[ablo]", err)
                            }
                        >
                            {children}
                        </AbloProvider>
                    </MfaLoginGate>
                </Suspense>
            </UserProfileProvider>
        </AuthProvider>
    );
}

function ProviderLoader() {
    return (
        <div className="flex min-h-dvh items-center justify-center bg-gray-50/80">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-200 border-t-gray-700" />
        </div>
    );
}
