"use client";
import { createContext, useState, type ReactNode } from "react";
import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { demo } from "./api";
import Link from "next/link";
export const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
export const auth = createContext<undefined | (() => Promise<string | null>)>(
  undefined,
);
type Props = { children: ReactNode };
function Cache({ children }: Props) {
  const [q] = useState(() => new QueryClient());
  return <QueryClientProvider client={q}>{children}</QueryClientProvider>;
}
function Session({ children }: Props) {
  const { isLoaded, userId, getToken } = useAuth();
  if (!isLoaded) return <div className="empty">Connecting to Clerk…</div>;
  return (
    <auth.Provider value={userId ? getToken : undefined}>
      <Cache key={userId || "out"}>{children}</Cache>
    </auth.Provider>
  );
}
export default function Providers({ children }: Props) {
  if (demo || !pk) return <Cache>{children}</Cache>;
  return (
    <ClerkProvider publishableKey={pk} afterSignOutUrl="/">
      <Session>{children}</Session>
    </ClerkProvider>
  );
}
export function Sign() {
  return demo ? <small>Preview mode</small> : <Link href="/">Sign in</Link>;
}
