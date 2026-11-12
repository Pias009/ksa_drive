"use client";

import { useState, useTransition } from "react";
import { Alert, btn } from "@/components/ui";
import { Spinner } from "@/components/forms";
import { submitForVerification } from "@/lib/actions/driver";

export function SubmitVerification({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <div className="pt-3">
      {error && <div className="mb-3"><Alert>{error}</Alert></div>}
      <button
        disabled={disabled || pending}
        onClick={() =>
          start(async () => {
            const res = await submitForVerification();
            if (res?.error) setError(res.error);
          })
        }
        className={`${btn("primary", "lg")} w-full`}
      >
        {pending ? <><Spinner /> Submitting…</> : "Submit for verification"}
      </button>
      <p className="mt-2 text-center text-xs text-muted">Our team usually reviews new chauffeurs within 24 hours. You&apos;ll get a notification.</p>
    </div>
  );
}
