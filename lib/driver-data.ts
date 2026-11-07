import "server-only";
import { db } from "@/lib/db";
import { fileUrl } from "@/lib/uploads";
import { parseJSON } from "@/lib/utils";

export async function getDriverFull(userId: string) {
  const p = await db.driverProfile.upsert({
    where: { userId },
    create: { userId },
    update: {},
    include: {
      documents: true,
      category: true,
      currentPlace: true,
      routes: { include: { points: { include: { place: true }, orderBy: { order: "asc" } } }, orderBy: { createdAt: "asc" } },
    },
  });
  return p;
}

export type DriverFull = Awaited<ReturnType<typeof getDriverFull>>;

export function docsForClient(p: DriverFull) {
  return p.documents.map((d) => ({ type: d.type, url: fileUrl(d.file), status: d.status, note: d.note }));
}

export function routesForClient(p: DriverFull) {
  return p.routes.map((r) => ({
    id: r.id,
    days: parseJSON<number[]>(r.days, []),
    startTime: r.startTime,
    endTime: r.endTime,
    active: r.active,
    points: r.points.map((pt) => pt.place.nameEn),
  }));
}

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export function detailsForClient(p: DriverFull) {
  return {
    nationalId: p.nationalId,
    licenseNo: p.licenseNo,
    licenseExpiry: iso(p.licenseExpiry),
    registrationNo: p.registrationNo,
    insuranceExpiry: iso(p.insuranceExpiry),
  };
}
