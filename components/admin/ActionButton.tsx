"use client";

import { useState, useTransition, type ReactNode } from "react";
import { btn } from "@/components/ui";
import { Spinner } from "@/components/forms";
import { cn } from "@/lib/utils";

type Result = { ok?: string; error?: string } | null | void;
type Msg = { ok?: string; error?: string } | null;

/** One-click admin action with optional inline confirm step and result message. */
export function ActionButton({
  action,
  children,
  variant = "secondary",
  size = "sm",
  confirm,
  className,
}: {
  action: () => Promise<Result>;
  children: ReactNode;
  variant?: Parameters<typeof btn>[0];
  size?: Parameters<typeof btn>[1];
  confirm?: string;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const run = () =>
    start(async () => {
      setAsking(false);
      try {
        setMsg((await action()) ?? null);
      } catch (e) {
        setMsg({ error: e instanceof Error ? e.message : "Failed" });
      }
    });

  return (
    <span className={cn("inline-flex flex-col items-start gap-1", className)}>
      {asking ? (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">{confirm}</span>
          <button onClick={run} className={btn(variant === "danger" ? "danger" : "primary", "sm")}>Yes</button>
          <button onClick={() => setAsking(false)} className={btn("ghost", "sm")}>No</button>
        </span>
      ) : (
        <button disabled={pending} onClick={() => (confirm ? setAsking(true) : run())} className={btn(variant, size)}>
          {pending && <Spinner />} {children}
        </button>
      )}
      {msg?.error ? <span className="text-xs text-rose-600">{msg.error}</span> : null}
      {msg?.ok ? <span className="max-w-xs text-xs text-emerald-700">{msg.ok}</span> : null}
    </span>
  );
}
