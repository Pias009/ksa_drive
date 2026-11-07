"use client";

import { btn } from "@/components/ui";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-6 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p className="mt-1 text-muted">Please try again. If it keeps happening, contact support.</p>
      <button onClick={reset} className={`${btn("primary")} mt-6`}>Try again</button>
    </div>
  );
}
