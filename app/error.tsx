"use client";

import { btn } from "@/components/ui";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-1 text-muted">Please try again. If it keeps happening, contact support.</p>
      {error?.message && (
        <pre className="mt-4 max-w-lg overflow-auto rounded-lg border border-line bg-stone-100 p-3 text-left font-mono text-xs text-rose-700 whitespace-pre-wrap">
          {error.message}
        </pre>
      )}
      <button onClick={reset} className={`${btn("primary")} mt-6`}>Try again</button>
    </div>
  );
}
