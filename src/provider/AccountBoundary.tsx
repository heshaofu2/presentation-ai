"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { GlobalGenerationManagers } from "@/components/notebook/GlobalGenerationManagers";
import { isPublicPresentationPath } from "@/lib/presentation/share-link";
import { usePresentationState } from "@/states/presentation-state";

export function AccountBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (isPublicPresentationPath(pathname)) return children;
  return <SignedInBoundary isAuthPage={pathname.startsWith("/auth/")}>{children}</SignedInBoundary>;
}

function SignedInBoundary({
  children,
  isAuthPage,
}: { children: ReactNode; isAuthPage: boolean }) {
  const { data, status } = useSession();
  const userId = data?.user.id;
  const queries = useQueryClient();
  const active = useRef<string | null>(null);
  const [ready, setReady] = useState<string>();
  useEffect(() => {
    if (status === "loading") return;
    if (active.current && active.current !== userId) {
      // Drop in-memory editor state, timers, cached RSC payloads and query data.
      // Unsaved journals remain keyed by their owner and document.
      queries.clear();
      window.location.replace(userId ? "/presentation" : "/auth/signin");
      return;
    }
    if (!userId || active.current) return;
    active.current = userId;
    const storage = usePresentationState.persist;
    storage?.setOptions({ name: "presentation-state:" + userId });
    void Promise.resolve(storage?.rehydrate()).finally(() => setReady(userId));
  }, [userId, status, queries]);

  if (isAuthPage) return children;
  if (!userId || ready !== userId) return null;
  return (
    <>
      {children}
      {data.user.aiEnabled && <GlobalGenerationManagers />}
    </>
  );
}
