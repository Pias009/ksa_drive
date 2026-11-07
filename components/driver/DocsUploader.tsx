"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/forms";
import { DOC_TYPES } from "@/lib/constants";
import { uploadDocument } from "@/lib/actions/driver";
import { cn } from "@/lib/utils";

type Doc = { type: string; url: string; status: string; note: string | null };

/** Shrink photos in the browser before upload (keeps uploads small on mobile data). */
async function resizeImage(file: File, max = 1600): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function DocsUploader({ docs }: { docs: Doc[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});

  async function onPick(type: string, file: File | undefined) {
    if (!file) return;
    setBusy(type);
    setErrors((e) => ({ ...e, [type]: "" }));
    const small = await resizeImage(file);
    const fd = new FormData();
    fd.set("type", type);
    fd.set("file", small);
    const res = await uploadDocument(fd);
    setBusy(null);
    if (res?.error) return setErrors((e) => ({ ...e, [type]: res.error! }));
    setPreviews((p) => ({ ...p, [type]: URL.createObjectURL(small) }));
    router.refresh();
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DOC_TYPES.map((d) => {
        const doc = docs.find((x) => x.type === d.type);
        const src = previews[d.type] ?? doc?.url;
        return (
          <div key={d.type} className={cn("rounded-2xl bg-white p-3 ring-1", doc?.status === "REJECTED" ? "ring-rose-300" : "ring-line")}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-medium">
                  {d.label} {d.required && <span className="text-rose-500">*</span>}
                </p>
                {d.hint && <p className="text-xs text-muted">{d.hint}</p>}
              </div>
              {doc && (
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    doc.status === "APPROVED" && "bg-emerald-100 text-emerald-800",
                    doc.status === "PENDING" && "bg-amber-100 text-amber-800",
                    doc.status === "REJECTED" && "bg-rose-100 text-rose-800",
                  )}
                >
                  {doc.status === "PENDING" ? "Uploaded" : doc.status.toLowerCase()}
                </span>
              )}
            </div>
            {doc?.status === "REJECTED" && doc.note && <p className="mt-1 text-xs text-rose-700">Admin: {doc.note}</p>}
            <label
              className={cn(
                "mt-2 flex aspect-[16/10] cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed transition",
                src ? "border-transparent bg-stone-100" : "border-line bg-cream hover:border-brand-300 hover:bg-brand-50",
              )}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture={d.type === "PHOTO" ? "user" : "environment"}
                className="sr-only"
                onChange={(e) => onPick(d.type, e.target.files?.[0])}
                disabled={busy !== null}
              />
              {busy === d.type ? (
                <span className="flex items-center gap-2 text-sm text-brand-700"><Spinner /> Uploading…</span>
              ) : src ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt={d.label} className="h-full w-full object-cover" />
              ) : (
                <span className="text-center text-sm text-muted">
                  <span className="mb-1 block text-2xl text-brand-400">⇪</span>
                  Tap to take or upload photo
                </span>
              )}
            </label>
            {src && busy !== d.type && <p className="mt-1.5 text-center text-xs text-brand-700">Tap the image to replace</p>}
            {errors[d.type] && <p className="mt-1 text-xs text-rose-600">{errors[d.type]}</p>}
          </div>
        );
      })}
    </div>
  );
}
