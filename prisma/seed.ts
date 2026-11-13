import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient, type DocType } from "../lib/generated/prisma/client";
import { normalizePlaceName } from "../lib/geo";
import { CITIES, CATEGORIES, RIYADH_DISTRICTS, SERVICES } from "./seed-data";
import { setupZonesAndFares } from "./zones-fares";

const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";
const adapter = (url.startsWith("postgres://") || url.startsWith("postgresql://"))
  ? new PrismaPg(new Pool({ connectionString: url }))
  : new PrismaBetterSqlite3({ url });

const db = new PrismaClient({ adapter });

const DOCS: DocType[] = [
  "PHOTO", "NID_FRONT", "NID_BACK", "LICENSE_FRONT", "LICENSE_BACK",
  "REGISTRATION", "CAR_FRONT", "CAR_SIDE", "CAR_INTERIOR",
];

function avatarSvg(name: string) {
  const ini = name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">
<rect width="400" height="400" fill="#D3EAE8"/><circle cx="200" cy="160" r="72" fill="#6FB6B3"/><path d="M60 400c10-90 70-140 140-140s130 50 140 140z" fill="#6FB6B3"/>
<text x="200" y="182" text-anchor="middle" font-family="sans-serif" font-size="64" font-weight="700" fill="#fff">${ini}</text></svg>`;
}

function placeholderSvg(title: string, sub: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
<rect width="640" height="400" rx="24" fill="#F4F5F0"/><rect x="16" y="16" width="608" height="368" rx="18" fill="none" stroke="#0B6466" stroke-width="4" stroke-dasharray="12 10"/>
<circle cx="120" cy="200" r="64" fill="#0B6466"/><path d="M92 236c30-10 48-24 30-40s-4-30 28-38" stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round"/>
<text x="220" y="190" font-family="sans-serif" font-size="30" font-weight="700" fill="#084A4C">${title}</text>
<text x="220" y="232" font-family="sans-serif" font-size="20" fill="#3d5a5b">${sub}</text></svg>`;
}

async function main() {
  console.log("Clearing tables…");
  await db.$transaction([
    db.notification.deleteMany(), db.rating.deleteMany(), db.report.deleteMany(),
    db.assignment.deleteMany(), db.rideStop.deleteMany(), db.ride.deleteMany(),
    db.driverRoutePoint.deleteMany(), db.driverRoute.deleteMany(), db.driverDocument.deleteMany(),
    db.driverProfile.deleteMany(), db.savedPlace.deleteMany(), db.auditLog.deleteMany(),
    db.place.deleteMany(), db.user.deleteMany(), db.trafficWindow.deleteMany(), db.fareConfig.deleteMany(),
    db.city.deleteMany(), db.carCategory.deleteMany(), db.service.deleteMany(), db.setting.deleteMany(),
  ]);

  console.log("Cities and places…");
  const cityIds: Record<string, string> = {};
  const placeIds: Record<string, string> = {};
  for (const c of CITIES) {
    const city = await db.city.create({ data: { nameEn: c.en, nameAr: c.ar, lat: c.lat, lng: c.lng } });
    cityIds[c.en] = city.id;
    await db.place.create({
      data: {
        nameEn: `${c.en} City Centre`, nameAr: `وسط ${c.ar}`, normalizedName: normalizePlaceName(`${c.en} City Centre`),
        cityId: city.id, kind: "landmark", lat: c.lat, lng: c.lng,
      },
    });
    for (const [en, ar, kind, lat, lng] of c.places) {
      const p = await db.place.create({
        data: { nameEn: en, nameAr: ar, normalizedName: normalizePlaceName(en), cityId: city.id, kind, lat, lng, usageCount: Math.floor(Math.random() * 40) },
      });
      placeIds[en] = p.id;
    }
    if (c.en === "Riyadh") {
      for (const [en, ar, lat, lng] of RIYADH_DISTRICTS) {
        const normalizedName = normalizePlaceName(en);
        const existing = await db.place.findUnique({ where: { normalizedName_cityId: { normalizedName, cityId: city.id } } });
        if (existing) {
          await db.place.update({ where: { id: existing.id }, data: { kind: "district", nameAr: ar } });
          placeIds[en] = existing.id;
          continue;
        }
        const p = await db.place.create({ data: { nameEn: en, nameAr: ar, normalizedName, cityId: city.id, kind: "district", lat, lng, usageCount: Math.floor(Math.random() * 25) } });
        placeIds[en] = p.id;
      }
    }
  }

  console.log("Catalogue and fares…");
  const catIds: Record<string, string> = {};
  for (const c of CATEGORIES) catIds[c.key] = (await db.carCategory.create({ data: c })).id;
  for (const s of SERVICES) await db.service.create({ data: s });

  await db.fareConfig.create({ data: {} }); // global default
  await db.fareConfig.create({ data: { cityId: cityIds.Riyadh, base: 10, perKm: 1.9, perStop: 6, perBreakMin: 0.5, minFare: 15 } });
  await db.fareConfig.create({ data: { cityId: cityIds.Jeddah, base: 10, perKm: 1.8, perStop: 5, perBreakMin: 0.5, minFare: 15 } });
  for (const city of ["Riyadh", "Jeddah", "Dammam"]) {
    await db.trafficWindow.create({ data: { cityId: cityIds[city], days: "[0,1,2,3,4]", start: "07:00", end: "09:00", multiplier: 1.2, label: "Morning rush" } });
    await db.trafficWindow.create({ data: { cityId: cityIds[city], days: "[0,1,2,3,4]", start: "16:00", end: "19:00", multiplier: 1.25, label: "Evening rush" } });
  }
  await db.trafficWindow.create({ data: { cityId: cityIds.Riyadh, days: "[4,5]", start: "20:00", end: "02:00", multiplier: 1.15, label: "Weekend nights" } });

  console.log("Users…");
  const hash = await bcrypt.hash("password123", 10);
  const adminHash = await bcrypt.hash("admin12345", 10);
  await db.user.create({
    data: { role: "SUPER_ADMIN", name: "Super Admin", email: "admin@goti.site", phone: "+966500000001", passwordHash: adminHash, cityId: cityIds.Riyadh },
  });
  await db.user.create({
    data: { role: "PASSENGER", name: "Sara Al-Qahtani", email: "passenger@goti.site", phone: "+966511111111", passwordHash: hash, cityId: cityIds.Riyadh, gender: "FEMALE" },
  });
  await db.user.create({
    data: { role: "PASSENGER", name: "Khalid Al-Harbi", email: "khalid@goti.site", phone: "+966511111112", passwordHash: hash, cityId: cityIds.Riyadh, gender: "MALE" },
  });

  const uploadsRoot = path.join(process.cwd(), "uploads");
  const drivers = [
    {
      name: "Ahmed Al-Otaibi", email: "driver@goti.site", phone: "+966522222221", gender: "MALE" as const, city: "Riyadh",
      car: { carMake: "Toyota", carModel: "Camry", carYear: 2022, carColor: "White", plateNumber: "ABJ 4821", categoryId: catIds.business, seats: 4, hasAC: true, services: JSON.stringify(["luggage", "water", "wifi"]) },
      verification: "APPROVED" as const, current: "Olaya", online: true, stars: [5, 5, 4, 5, 5, 4, 5, 5],
      routes: [{ points: ["Olaya", "Al Wurud", "King Abdullah Financial District (KAFD)"], days: "[0,1,2,3,4,5,6]", start: "05:00", end: "23:59" }],
    },
    {
      name: "Noura Al-Shehri", email: "noura@goti.site", phone: "+966522222222", gender: "FEMALE" as const, city: "Riyadh",
      car: { carMake: "GMC", carModel: "Yukon", carYear: 2023, carColor: "Black", plateNumber: "RKD 1190", categoryId: catIds.suv, seats: 7, hasAC: true, services: JSON.stringify(["women_only", "child_seat", "luggage"]) },
      verification: "APPROVED" as const, current: "Al Malaz", online: true, stars: [5, 5, 5, 5, 4, 5, 5, 5, 5],
      routes: [{ points: ["King Khalid International Airport", "Granada Mall", "Al Malaz"], days: "[0,1,2,3,4,5,6]", start: "00:00", end: "23:59" }],
    },
    {
      name: "Faisal Al-Ghamdi", email: "faisal@goti.site", phone: "+966522222223", gender: "MALE" as const, city: "Jeddah",
      car: { carMake: "Kia", carModel: "Carnival", carYear: 2021, carColor: "Black", plateNumber: "JDA 7302", categoryId: catIds.suv, seats: 7, hasAC: true, services: JSON.stringify(["luggage", "child_seat", "wheelchair"]) },
      verification: "APPROVED" as const, current: "Al Hamra", online: false, stars: [5, 4, 4, 5],
      routes: [{ points: ["King Abdulaziz International Airport", "Al Salamah", "Al Balad (Historic Jeddah)"], days: "[0,1,2,3,4,5,6]", start: "05:00", end: "22:00" }],
    },
    {
      name: "Saad Al-Shammari", email: "saad@goti.site", phone: "+966522222225", gender: "MALE" as const, city: "Riyadh",
      car: { carMake: "Toyota", carModel: "Yaris", carYear: 2020, carColor: "Silver", plateNumber: "RSA 2210", categoryId: catIds.economy, seats: 4, hasAC: true, services: JSON.stringify(["luggage"]) },
      verification: "APPROVED" as const, current: "Al Yasmin", online: true, stars: [4, 5, 4, 3, 4, 5],
      routes: [{ points: ["Al Yasmin", "Al Sahafa", "Olaya"], days: "[0,1,2,3,4,5,6]", start: "06:00", end: "23:00" }],
    },
    {
      name: "Omar Al-Dosari", email: "omar@goti.site", phone: "+966522222224", gender: "MALE" as const, city: "Riyadh",
      car: { carMake: "Nissan", carModel: "Sunny", carYear: 2019, carColor: "Grey", plateNumber: "BHS 3307", categoryId: catIds.economy, seats: 4, hasAC: false, services: JSON.stringify([]) },
      verification: "PENDING" as const, current: null, online: false, stars: [] as number[],
      routes: [{ points: ["Al Naseem", "Al Rawdah", "Granada Mall"], days: "[0,1,2,3,4]", start: "07:00", end: "17:00" }],
    },
  ];

  for (const d of drivers) {
    const user = await db.user.create({
      data: { role: "DRIVER", name: d.name, email: d.email, phone: d.phone, passwordHash: hash, cityId: cityIds[d.city], gender: d.gender },
    });
    const profile = await db.driverProfile.create({
      data: {
        userId: user.id, ...d.car,
        nationalId: "1" + d.phone.slice(-9), licenseNo: "L" + d.phone.slice(-7), registrationNo: "R" + d.phone.slice(-6),
        licenseExpiry: new Date("2028-05-01"), insuranceExpiry: new Date("2027-03-01"),
        verification: d.verification, submittedAt: new Date(), verifiedAt: d.verification === "APPROVED" ? new Date() : null,
        availability: d.online ? "ONLINE" : "OFFLINE", lastSeenAt: d.online ? new Date() : null,
        currentPlaceId: d.current ? placeIds[d.current] : null,
      },
    });
    const dir = path.join(uploadsRoot, "drivers", profile.id);
    fs.mkdirSync(dir, { recursive: true });
    for (const type of DOCS) {
      const file = `drivers/${profile.id}/${type}-seed.svg`;
      fs.writeFileSync(path.join(uploadsRoot, file), type === "PHOTO" ? avatarSvg(d.name) : placeholderSvg(type.replace("_", " "), `${d.name} · sample document`));
      await db.driverDocument.create({
        data: { driverId: profile.id, type, file, status: d.verification === "APPROVED" ? "APPROVED" : "PENDING" },
      });
      if (type === "PHOTO") await db.user.update({ where: { id: user.id }, data: { photo: `/api/files/${file}` } });
    }
    for (const r of d.routes) {
      await db.driverRoute.create({
        data: {
          driverId: profile.id, days: r.days, startTime: r.start, endTime: r.end,
          points: { create: r.points.map((name, order) => ({ order, placeId: placeIds[name] })) },
        },
      });
    }
  }

  console.log("Past rides & ratings…");
  const khalid = await db.user.findUniqueOrThrow({ where: { email: "khalid@goti.site" } });
  const sara = await db.user.findUniqueOrThrow({ where: { email: "passenger@goti.site" } });
  const comments = ["Very polite and on time", "Clean car, smooth drive", "Great driver", "Helped with my bags", null, "Knew the way well", null, "Excellent service"];
  for (const d of drivers) {
    if (!d.stars.length) continue;
    const driver = await db.user.findUniqueOrThrow({ where: { email: d.email } });
    const from = d.routes[0].points[0];
    const to = d.routes[0].points[d.routes[0].points.length - 1];
    for (const [i, stars] of d.stars.entries()) {
      const passenger = i % 2 ? sara : khalid;
      const when = new Date(Date.now() - (i + 1) * 26 * 3600_000);
      const fare = 40 + i * 3;
      const ride = await db.ride.create({
        data: {
          passengerId: passenger.id, driverId: driver.id, cityId: cityIds[d.city], tripType: "STANDARD",
          km: 15, minutes: 30, recommendedFare: fare, minFare: fare - 5, maxFare: fare + 10, offeredFare: fare, finalFare: fare,
          vat: Math.round((fare - fare / 1.15) * 100) / 100, commission: Math.round((fare / 1.15) * 0.15 * 100) / 100,
          status: "COMPLETED", scheduledAt: when, createdAt: new Date(when.getTime() - 2 * 3600_000), expiresAt: when,
          assignedAt: when, acceptedAt: when, arrivedAt: when, startedAt: when, completedAt: new Date(when.getTime() + 30 * 60_000),
          pickupPlaceId: placeIds[from],
          stops: { create: [{ order: 0, placeId: placeIds[from], type: "PICKUP" }, { order: 1, placeId: placeIds[to], type: "DROPOFF" }] },
          ratings: { create: { fromUserId: passenger.id, toUserId: driver.id, stars, comment: comments[i % comments.length] } },
        },
      });
      void ride;
    }
    const avg = d.stars.reduce((a, b) => a + b, 0) / d.stars.length;
    await db.user.update({ where: { id: driver.id }, data: { avgRating: Math.round(avg * 100) / 100, ratingCount: d.stars.length } });
  }

  await setupZonesAndFares(db); // service zones, in-city fares per car type, city-to-city fares
  console.log("Done.");
  console.log("  Admin:     admin@goti.site / admin12345");
  console.log("  Passenger: passenger@goti.site / password123");
  console.log("  Driver:    driver@goti.site / password123 (Riyadh, route Olaya → KAFD)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
