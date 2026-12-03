"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";

export default function CheckError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="rounded-lg border border-line bg-card p-6">
      <h2 className="font-semibold">The check didn&apos;t finish</h2>
      <p className="mt-2 text-sm text-muted">
        Usually a slow or failing nameserver. Nothing was cached, so trying again does a fresh lookup.
      </p>
      <button
        type="button"
        onClick={() => retry()}
        className="mt-4 rounded-md border border-line px-3 py-1.5 text-sm hover:border-foreground"
      >
        Try again
      </button>
    </section>
  );
}
