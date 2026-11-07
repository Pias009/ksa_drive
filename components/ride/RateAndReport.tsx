"use client";

import { useState, useTransition } from "react";
import { Alert, btn, inputCls } from "@/components/ui";
import { StarPicker } from "@/components/ride/parts";
import { rateRide, reportIssue } from "@/lib/actions/ride";
import { REPORT_CATEGORIES } from "@/lib/constants";

export function RateAndReport({ rideId, who, rated, onDone }: { rideId: string; who: string; rated: number | null; onDone?: () => void }) {
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [reporting, setReporting] = useState(false);
  const [cat, setCat] = useState(REPORT_CATEGORIES[0]);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      {rated ? (
        <p className="text-sm text-muted">You rated {who}: <span className="text-amber-500">{"★".repeat(rated)}</span></p>
      ) : (
        <div className="space-y-3">
          <p className="font-medium">How was your trip with {who}?</p>
          <StarPicker value={stars} onChange={setStars} />
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} placeholder="Add a comment (optional)" className={`${inputCls} h-auto py-2`} />
          <button
            disabled={!stars || pending}
            onClick={() => start(async () => {
              const r = await rateRide(rideId, stars, comment);
              setMsg(r);
              if (r?.ok) onDone?.();
            })}
            className={btn("primary")}
          >
            Submit rating
          </button>
        </div>
      )}
      {msg?.error && <Alert>{msg.error}</Alert>}
      {msg?.ok && <Alert tone="success">{msg.ok}</Alert>}

      {!reporting ? (
        <button onClick={() => setReporting(true)} className="text-sm font-medium text-rose-600 hover:underline">Report a problem</button>
      ) : (
        <div className="space-y-2 rounded-xl bg-rose-50/60 p-3 ring-1 ring-rose-100">
          <select value={cat} onChange={(e) => setCat(e.target.value)} className={inputCls}>
            {REPORT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="What happened?" className={`${inputCls} h-auto py-2`} />
          <div className="flex gap-2">
            <button disabled={pending} onClick={() => start(async () => {
              const r = await reportIssue(rideId, cat, text);
              setMsg(r);
              if (r?.ok) setReporting(false);
            })} className={btn("danger", "sm")}>Send report</button>
            <button onClick={() => setReporting(false)} className={btn("ghost", "sm")}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
