"use client";

import { useState, useTransition } from "react";
import { setDocStatus } from "@/lib/actions/admin";
import { inputCls } from "@/components/ui";
import { cn } from "@/lib/utils";

type Doc = { id: string; url: string; status: string; note: string | null; uploaded: string };

export function DocReview({ label, required, doc }: { label: string; required: boolean; doc: Doc | null }) {
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [zoom, setZoom] = useState(false);

  return (
    <div className={cn("rounded-xl p-3 ring-1", doc?.status === "APPROVED" ? "ring-emerald-200 bg-emerald-50/40" : doc?.status === "REJECTED" ? "ring-rose-200 bg-rose-50/40" : "ring-line bg-white")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label}{required && <span className="text-rose-500"> *</span>}</p>
        {doc && <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", doc.status === "APPROVED" ? "bg-emerald-100 text-emerald-800" : doc.status === "REJECTED" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800")}>{doc.status.toLowerCase()}</span>}
      </div>
      {doc ? (
        <>
          <button onClick={() => setZoom(true)} className="block aspect-[16/10] w-full overflow-hidden rounded-lg bg-stone-100" aria-label={`Zoom ${label}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={doc.url} alt={label} className="h-full w-full object-cover" />
          </button>
          <p className="mt-1 text-[11px] text-muted">Uploaded {doc.uploaded}</p>
          {doc.note && doc.status === "REJECTED" && <p className="text-xs text-rose-700">Note: {doc.note}</p>}
          {rejecting ? (
            <div className="mt-2 space-y-2">
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What's wrong? e.g. blurry, expired" className={inputCls} autoFocus />
              <div className="flex gap-2">
                <button disabled={pending} onClick={() => start(async () => { await setDocStatus(doc.id, "REJECTED", note); setRejecting(false); })} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white">Reject photo</button>
                <button onClick={() => setRejecting(false)} className="rounded-lg px-3 py-1.5 text-xs text-muted">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex gap-2">
              <button disabled={pending || doc.status === "APPROVED"} onClick={() => start(() => setDocStatus(doc.id, "APPROVED"))} className="flex-1 rounded-lg bg-emerald-600 py-1.5 text-xs font-medium text-white disabled:opacity-40">✓ OK</button>
              <button disabled={pending} onClick={() => setRejecting(true)} className="flex-1 rounded-lg bg-white py-1.5 text-xs font-medium text-rose-600 ring-1 ring-rose-200">✕ Reject</button>
            </div>
          )}
          {zoom && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setZoom(false)} role="dialog" aria-label={label}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={doc.url} alt={label} className="max-h-full max-w-full rounded-lg" />
              <button className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-sm font-medium">Close</button>
            </div>
          )}
        </>
      ) : (
        <div className="flex aspect-[16/10] items-center justify-center rounded-lg border-2 border-dashed border-line text-xs text-muted">Not uploaded</div>
      )}
    </div>
  );
}
