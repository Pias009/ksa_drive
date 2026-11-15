import Link from "next/link";
import { Card, PageTitle } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/utils";

export const metadata = { title: "Audit log" };

const LINK: Record<string, (id: string) => string> = {
  driver: (id) => `/admin/verification/${id}`,
  user: (id) => `/admin/users/${id}`,
  ride: (id) => `/admin/rides/${id}`,
};

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdmin();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const logs = await db.auditLog.findMany({ include: { admin: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * 50, take: 51 });
  return (
    <div>
      <PageTitle title="Audit log" sub="Every admin action, newest first." />
      <Card className="overflow-x-auto">
        <table className="w-full sm:min-w-[720px] text-sm stack-sm">
          <thead className="bg-cream text-left text-xs text-muted"><tr><th className="px-4 py-2.5">When</th><th className="px-4">Admin</th><th className="px-4">Action</th><th className="px-4">Target</th><th className="px-4">Details</th></tr></thead>
          <tbody>
            {logs.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-muted">No admin actions yet.</td></tr>}
            {logs.slice(0, 50).map((l) => (
              <tr key={l.id} className="border-t border-line align-top">
                <td data-label="" className="whitespace-nowrap px-4 py-2 text-xs text-muted">{fmtDateTime(l.createdAt)}</td>
                <td data-label="Admin" className="px-4 py-2">{l.admin.name}</td>
                <td data-label="Action" className="px-4 py-2 font-mono text-xs">{l.action}</td>
                <td data-label="Target" className="px-4 py-2 text-xs">{l.targetId && LINK[l.targetType] ? <Link href={LINK[l.targetType](l.targetId)} className="text-brand-700 underline">{l.targetType}</Link> : l.targetType}</td>
                <td data-label="Details" className="max-w-md truncate px-4 py-2 text-xs text-muted" title={l.details ?? ""}>{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-4 flex gap-2 text-sm">
        {page > 1 && <Link href={`?page=${page - 1}`} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">← Newer</Link>}
        {logs.length > 50 && <Link href={`?page=${page + 1}`} className="rounded-lg bg-white px-3 py-1.5 ring-1 ring-line">Older →</Link>}
      </div>
    </div>
  );
}
