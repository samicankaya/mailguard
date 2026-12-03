"use client";

import { useActionState } from "react";
import { checkAction, type FormState } from "@/app/actions";

const initial: FormState = { error: null, value: "" };

export function CheckForm({ autoFocus = false }: { autoFocus?: boolean }) {
  const [state, formAction, pending] = useActionState(checkAction, initial);

  return (
    <form action={formAction} className="w-full">
      <div className="flex gap-2">
        <label htmlFor="domain" className="sr-only">
          Domain
        </label>
        <input
          id="domain"
          name="domain"
          defaultValue={state.value}
          placeholder="example.com"
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "domain-error" : undefined}
          className="min-w-0 flex-1 rounded-md border border-line bg-card px-3 py-2.5 font-mono text-sm outline-none focus:border-foreground"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-60"
        >
          {pending ? "Checking…" : "Check"}
        </button>
      </div>
      {state.error && (
        <p id="domain-error" role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
