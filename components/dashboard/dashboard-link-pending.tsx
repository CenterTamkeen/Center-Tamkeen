"use client";

import { useLinkStatus } from "next/link";

export function DashboardLinkPending() {
  const { pending } = useLinkStatus();

  return (
    <span role="status" className="ms-auto inline-flex shrink-0">
      {pending ? (
        <>
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin"
          />
          <span className="sr-only">جاري فتح الصفحة</span>
        </>
      ) : null}
    </span>
  );
}
