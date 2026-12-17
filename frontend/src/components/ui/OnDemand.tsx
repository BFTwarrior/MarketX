"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";

/** Preserve each panel's close effects and local state after the first interaction. */
export function OnDemand({ active, children }: { active: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(active);
  useEffect(() => {
    if (active) setMounted(true);
  }, [active]);
  return active || mounted ? <Suspense fallback={null}>{children}</Suspense> : null;
}
