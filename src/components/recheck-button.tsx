"use client";

import { useState, useTransition } from "react";
import { recheckAction } from "@/app/actions";

export function RecheckButton({ domain }: { domain: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await recheckAction(domain);
            setError(result.error);
          })
        }
        className="rounded-md border border-line px-3 py-1.5 text-sm hover:border-foreground disabled:opacity-60"
      >
        {pending ? "Checking…" : "Check again"}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </span>
      )}
    </div>
  );
}
