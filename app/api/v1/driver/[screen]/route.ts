import { redirect } from "next/navigation";
import { requireDriver } from "@/lib/auth";
import { DOC_LABEL, DOC_TYPES } from "@/lib/constants";
import { db } from "@/lib/db";
import { detailsForClient, docsForClient, getDriverFull, routesForClient } from "@/lib/driver-data";
import { json, rideRow, run } from "@/lib/mobile-api";
import { ksaStartOfDay, nowMs, parseJSON } from "@/lib/utils";

// GET /api/v1/driver/<screen> — the data each chauffeur page of the website loads, as JSON for the app.

/** Website's chauffeur app layout: phone added, documents submitted and approved. */
async function approvedDriver() {
  const user = await requireDriver();
  if (!user.phone) redirect("/onboarding");
  if (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN") {
    const v = user.driver?.verification ?? "DRAFT";
    if (v === "DRAFT") redirect("/driver/onboarding");
    if (v !== "APPROVED") redirect("/driver/pending");
  }
  return user;
}

/** Website's sign-up layout (onboarding / pending): only the phone number is required. */
async function setupDriver() {
  const user = await requireDriver();
  if (!user.phone) redirect("/onboarding");
  return user;
}

const dayKey = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const categoriesList = () => db.carCategory.findMany({ where: { enabled: true }, orderBy: { sort: "asc" }, select: { id: true, name: true, minSeats: true } });
const docTypes = () => DOC_TYPES.map((d) => ({ type: d.type, label: d.label, hint: d.hint, required: d.required }));

const soon = (d: Date | null) => Boolean(d && d.getTime() - nowMs() < 30 * 86400_000);

/** Average, star breakdown and the latest reviews (first names only). */
async function ratingOf(user: { id: string; avgRating: number; ratingCount: number }) {
  const [groups, recent] = await Promise.all([
    db.rating.groupBy({ by: ["stars"], where: { toUserId: user.id }, _count: true }),
    db.rating.findMany({ where: { toUserId: user.id }, include: { fromUser: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);
  return {
    avg: user.avgRating,
    count: user.ratingCount,
    stars: [5, 4, 3, 2, 1].map((n) => ({ stars: n, count: groups.find((g) => g.stars === n)?._count ?? 0 })),
    recent: recent.map((r) => ({ id: r.id, stars: r.stars, comment: r.comment, from: r.fromUser.name.split(" ")[0], at: r.createdAt })),
  };
}

const SCREENS: Record<string, () => Promise<unknown>> = {
  /** /driver — today's numbers, the active / offline card, offers and assignments (live list: /api/driver/feed). */
  async home() {
    const user = await approvedDriver();
    const p = user.driver!;
    const since = ksaStartOfDay(nowMs());
    const [today, routes] = await Promise.all([
      db.ride.findMany({ where: { driverId: user.id, status: "COMPLETED", completedAt: { gte: since } }, select: { finalFare: true, vat: true, commission: true } }),
      db.driverRoute.findMany({ where: { driverId: p.id, active: true }, include: { points: { include: { place: true }, orderBy: { order: "asc" } } } }),
    ]);
    const earned = today.reduce((a, r) => a + (r.finalFare ?? 0) - r.vat - r.commission, 0);
    return {
      name: user.name.split(" ")[0],
      cityId: user.cityId,
      todayTrips: today.length,
      todayEarned: Math.round(earned),
      rating: user.ratingCount ? user.avgRating : null,
      availability: p.availability,
      initialArea: p.currentPlace ? { id: p.currentPlace.id, nameEn: p.currentPlace.nameEn } : null,
      routes: routes.map((r) => r.points.map((x) => x.place.nameEn).join(" → ")),
      car: `${p.carMake ?? ""} ${p.carModel ?? ""} · ${p.plateNumber ?? ""}`,
    };
  },

  /** /driver/earnings */
  async earnings() {
    const user = await approvedDriver();
    const now = nowMs();
    const rides = await db.ride.findMany({
      where: { driverId: user.id, status: "COMPLETED", completedAt: { gte: new Date(now - 30 * 24 * 3600_000) } },
      include: { stops: { include: { place: true }, orderBy: { order: "asc" } } },
      orderBy: { completedAt: "desc" },
    });
    const net = (r: (typeof rides)[number]) => (r.finalFare ?? 0) - r.vat - r.commission;
    const sum = (days: number) => rides.filter((r) => r.completedAt && now - r.completedAt.getTime() < days * 86400_000).reduce((a, r) => a + net(r), 0);
    const byDay = new Map<string, number>();
    for (let i = 13; i >= 0; i--) byDay.set(dayKey(new Date(now - i * 86400_000)), 0);
    for (const r of rides) {
      const k = dayKey(r.completedAt!);
      if (byDay.has(k)) byDay.set(k, (byDay.get(k) ?? 0) + net(r));
    }
    return {
      totals: [
        { label: "Today", value: Math.round(sum(1)) },
        { label: "Last 7 days", value: Math.round(sum(7)) },
        { label: "Last 30 days", value: Math.round(sum(30)) },
        { label: "All time", value: Math.round(user.driver?.earningsTotal ?? 0) },
      ],
      days: [...byDay.entries()].map(([k, v]) => ({ label: k.slice(8), value: Math.round(v) })),
      rides: rides.map((r) => ({
        id: r.id,
        completedAt: r.completedAt,
        route: `${r.stops[0]?.place.nameEn} → ${r.stops[r.stops.length - 1]?.place.nameEn}`,
        fare: r.finalFare,
        fees: Math.round((r.commission + r.vat) * 100) / 100,
        earned: Math.round(net(r) * 100) / 100,
      })),
    };
  },

  /** /driver/history */
  async history() {
    const user = await approvedDriver();
    const rides = await db.ride.findMany({
      where: { driverId: user.id },
      include: { stops: { include: { place: true }, orderBy: { order: "asc" } }, passenger: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return {
      sub: `${rides.length} trips · rating ${user.ratingCount ? `★ ${user.avgRating.toFixed(1)} (${user.ratingCount})` : "no ratings yet"}`,
      rides: rides.map((r) => rideRow(r, r.passenger.name)),
    };
  },

  /** /driver/profile — the "You" tab. */
  async profile() {
    const user = await approvedDriver();
    const p = user.driver;
    const since = new Date(nowMs() - 90 * 86400_000);
    const [recent, latest, trips] = await Promise.all([
      db.rating.aggregate({ where: { toUserId: user.id, createdAt: { gte: since } }, _avg: { stars: true }, _count: true }),
      db.rating.findMany({ where: { toUserId: user.id }, orderBy: { createdAt: "desc" }, select: { stars: true }, take: 500 }),
      db.ride.count({ where: { driverId: user.id, status: "COMPLETED" } }),
    ]);
    const firstMiss = latest.findIndex((r) => r.stars < 5);
    return {
      name: user.name,
      photo: user.photo,
      car: [p?.carColor, p?.carMake, p?.carModel].filter(Boolean).join(" "),
      plate: p?.plateNumber ?? null,
      recentAvg: recent._count ? recent._avg.stars ?? 0 : null,
      recentCount: recent._count,
      streak: firstMiss === -1 ? latest.length : firstMiss,
      trips,
    };
  },

  /** App only: "My profile", everything goti has on file about this chauffeur, to read. Changes are made on /driver/profile/edit. */
  async details() {
    const user = await approvedDriver();
    const p = await getDriverFull(user.id);
    const monthAgo = new Date(nowMs() - 30 * 86400_000);
    const [city, services, rating, trips, month] = await Promise.all([
      user.cityId ? db.city.findUnique({ where: { id: user.cityId }, select: { nameEn: true } }) : null,
      db.service.findMany({ select: { key: true, label: true } }),
      ratingOf(user),
      db.ride.count({ where: { driverId: user.id, status: "COMPLETED" } }),
      db.ride.findMany({ where: { driverId: user.id, status: "COMPLETED", completedAt: { gte: monthAgo } }, select: { finalFare: true, vat: true, commission: true } }),
    ]);
    const expiry = (d: Date | null) => ({ date: d, expired: Boolean(d && d.getTime() < nowMs()), soon: soon(d) });
    return {
      name: user.name,
      photo: user.photo,
      joinedAt: user.createdAt,
      verifiedAt: p.verifiedAt,
      trips,
      rating,
      personal: {
        phone: user.phone,
        email: user.email,
        city: city?.nameEn ?? null,
        gender: user.gender,
        idType: p.idType,
        nationalId: p.nationalId,
        birthDate: p.birthDate,
        experienceYears: p.experienceYears,
        languages: parseJSON<string[]>(p.languages, []),
      },
      car: {
        ...carFields(p),
        category: p.category?.name ?? null,
        services: parseJSON<string[]>(p.services, []).map((k) => services.find((s) => s.key === k)?.label ?? k),
      },
      papers: { licenseNo: p.licenseNo, license: expiry(p.licenseExpiry), registrationNo: p.registrationNo, insurance: expiry(p.insuranceExpiry) },
      docs: DOC_TYPES.map((t) => {
        const doc = docsForClient(p).find((d) => d.type === t.type);
        return { type: t.type, label: t.label, required: t.required, url: doc?.url ?? null, status: doc?.status ?? null, note: doc?.note ?? null };
      }),
      acceptAnywhere: p.acceptAnywhere,
      routes: routesForClient(p),
      earnings: {
        month: Math.round(month.reduce((a, r) => a + (r.finalFare ?? 0) - r.vat - r.commission, 0)),
        total: Math.round(p.earningsTotal),
      },
    };
  },

  /** /driver/profile/edit — profile, car, documents and rating. */
  async edit() {
    const user = await approvedDriver();
    const p = await getDriverFull(user.id);
    const [categories, rating] = await Promise.all([categoriesList(), ratingOf(user)]);
    return {
      verifiedAt: p.verifiedAt,
      licenseExpiry: p.licenseExpiry,
      licenseSoon: soon(p.licenseExpiry),
      insuranceExpiry: p.insuranceExpiry,
      insuranceSoon: soon(p.insuranceExpiry),
      rating,
      user: { name: user.name, phone: user.phone ?? "", email: user.email, hasPassword: Boolean(user.passwordHash) },
      car: carFields(p),
      categories,
      docTypes: docTypes(),
      docs: docsForClient(p),
      details: detailsForClient(p),
    };
  },

  /** /driver/routes */
  async routes() {
    const user = await approvedDriver();
    const p = await getDriverFull(user.id);
    return { routes: routesForClient(p), cityId: user.cityId, acceptAnywhere: p.acceptAnywhere };
  },

  /** /driver/onboarding — car, documents, routes, submit. */
  async onboarding() {
    const user = await setupDriver();
    const p = await getDriverFull(user.id);
    if (p.verification === "APPROVED") redirect("/driver");
    if (p.verification === "PENDING") redirect("/driver/pending");
    const hasCar = Boolean(p.plateNumber && p.categoryId);
    const docsDone = DOC_TYPES.filter((d) => d.required).every((d) => p.documents.some((x) => x.type === d.type)) && Boolean(p.nationalId && p.licenseNo);
    const routesDone = p.routes.length > 0 || p.acceptAnywhere;
    return {
      verification: p.verification,
      rejectReason: p.verification === "REJECTED" ? p.rejectReason ?? "Please check your documents." : null,
      done: { car: hasCar, docs: docsDone, routes: routesDone },
      fallback: !hasCar ? "car" : !docsDone ? "docs" : p.routes.length === 0 ? "routes" : "review",
      car: carFields(p),
      carSummary: hasCar ? `${p.carMake} ${p.carModel} ${p.carYear ?? ""} · ${p.plateNumber} · ${p.category?.name} · ${p.seats} seats` : "Add car details",
      docsSummary: `${p.documents.length} of ${DOC_TYPES.length} uploaded${p.nationalId ? " · ID number added" : " · ID number missing"}`,
      routesSummary: p.routes.length ? p.routes.map((r) => r.points.map((x) => x.place.nameEn).join(" → ")).join(" | ") : p.acceptAnywhere ? "Anywhere in your city" : "Add a route",
      categories: await categoriesList(),
      docTypes: docTypes(),
      docs: docsForClient(p),
      details: detailsForClient(p),
      routes: routesForClient(p),
      cityId: user.cityId,
      acceptAnywhere: p.acceptAnywhere,
    };
  },

  /** /driver/pending — waiting for the team, or changes needed. */
  async pending() {
    const user = await setupDriver();
    const p = await getDriverFull(user.id);
    if (p.verification === "APPROVED") redirect("/driver");
    if (p.verification === "DRAFT") redirect("/driver/onboarding");
    return {
      rejected: p.verification === "REJECTED",
      rejectReason: p.rejectReason,
      submittedAt: p.submittedAt,
      rejectedDocs: p.documents.filter((d) => d.status === "REJECTED").map((d) => ({ id: d.id, label: DOC_LABEL[d.type], note: d.note })),
    };
  },
};

function carFields(p: { carMake: string | null; carModel: string | null; carYear: number | null; carColor: string | null; plateNumber: string | null; categoryId: string | null; seats: number }) {
  return { carMake: p.carMake, carModel: p.carModel, carYear: p.carYear, carColor: p.carColor, plateNumber: p.plateNumber, categoryId: p.categoryId, seats: p.seats };
}

export async function GET(request: Request, ctx: RouteContext<"/api/v1/driver/[screen]">) {
  const { screen } = await ctx.params;
  const load = Object.hasOwn(SCREENS, screen) ? SCREENS[screen] : null;
  if (!load) return json({ error: "Not found." }, 404);
  return run(request, load);
}
