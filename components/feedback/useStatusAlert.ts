"use client";

import { useEffect, useRef } from "react";
import { toast, type ToastInput } from "@/components/feedback/feedback";

/**
 * Fires a popup + sound when a polled `status` changes (not on first load).
 * `messages` maps the new status to the toast to show.
 */
export function useStatusAlert(status: string | undefined, messages: Partial<Record<string, ToastInput>>) {
  const prev = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!status) return;
    if (prev.current && prev.current !== status) {
      const m = messages[status];
      if (m) toast({ id: `status-${status}-${Date.now()}`, ...m });
    }
    prev.current = status;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);
}
