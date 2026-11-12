import fs from "node:fs/promises";
import { getUser, isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveUpload } from "@/lib/uploads";

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", svg: "image/svg+xml" };

// Private driver files: admins and the owner can see everything;
// any logged-in user can see a driver's profile PHOTO (shown on offers).
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[...path]">) {
  const { path: parts } = await ctx.params;
  const rel = parts.join("/");
  const user = await getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const doc = await db.driverDocument.findFirst({ where: { file: rel }, include: { driver: { include: { user: { select: { name: true } } } } } });
  if (!doc) return new Response("Not found", { status: 404 });
  const allowed = isAdmin(user.role) || doc.driver.userId === user.id || doc.type === "PHOTO";
  if (!allowed) return new Response("Forbidden", { status: 403 });

  try {
    const data = await fs.readFile(resolveUpload(rel));
    const ext = rel.split(".").pop() ?? "";
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": MIME[ext] ?? "application/octet-stream",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
  } catch {
    // File missing on this server (e.g. serverless /tmp was reset): show a placeholder instead of a broken image.
    return new Response(placeholder(doc.type, doc.driver.user.name), {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
    });
  }
}

function placeholder(type: string, name: string) {
  const esc = (t: string) => t.replace(/[<>&"]/g, "");
  if (type === "PHOTO") {
    const ini = esc(name.split(/\s+/).map((w) => w[0] ?? "").slice(0, 2).join("").toUpperCase());
    return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#D3EAE8"/><text x="100" y="118" text-anchor="middle" font-family="sans-serif" font-size="64" font-weight="700" fill="#0B6466">${ini}</text></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" rx="24" fill="#F4F5F0"/><rect x="16" y="16" width="608" height="368" rx="18" fill="none" stroke="#9fb9b8" stroke-width="3" stroke-dasharray="10 8"/><text x="320" y="190" text-anchor="middle" font-family="sans-serif" font-size="26" font-weight="700" fill="#084A4C">${esc(type.replace(/_/g, " "))}</text><text x="320" y="228" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#5b7172">File not available on this server: ask the chauffeur to re-upload</text></svg>`;
}
