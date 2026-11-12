// One-off: add test accounts (an APPROVED chauffeur + a passenger). Safe to re-run (skips emails that exist).
import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../lib/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }) });
const EMAIL = "chauffeur@goti.site";

const CUSTOMER = "customer@goti.site";

async function customer() {
  if (await db.user.findUnique({ where: { email: CUSTOMER } })) return console.log("Already exists:", CUSTOMER);
  const riyadh = await db.city.findFirst({ where: { nameEn: "Riyadh" } });
  const u = await db.user.create({
    data: { role: "PASSENGER", name: "Test Customer", email: CUSTOMER, phone: "+966544444441", passwordHash: await bcrypt.hash("password123", 10), cityId: riyadh?.id, gender: "MALE" },
  });
  console.log("Created", CUSTOMER, "user", u.id);
}

async function main() {
  await customer();
  if (await db.user.findUnique({ where: { email: EMAIL } })) return console.log("Already exists:", EMAIL);
  const riyadh = await db.city.findFirst({ where: { nameEn: "Riyadh" } });
  const economy = await db.carCategory.findFirst({ where: { key: "economy" } });
  const olaya = await db.place.findFirst({ where: { nameEn: "Olaya" } });
  const user = await db.user.create({
    data: { role: "DRIVER", name: "Test Chauffeur", email: EMAIL, phone: "+966533333331", passwordHash: await bcrypt.hash("password123", 10), cityId: riyadh?.id, gender: "MALE" },
  });
  const p = await db.driverProfile.create({
    data: {
      userId: user.id, carMake: "Toyota", carModel: "Corolla", carYear: 2023, carColor: "White", plateNumber: "GTI 1001",
      categoryId: economy?.id, seats: 4, hasAC: true, services: JSON.stringify(["luggage"]),
      nationalId: "1533333331", licenseNo: "L3333331", registrationNo: "R333331",
      licenseExpiry: new Date("2029-01-01"), insuranceExpiry: new Date("2028-01-01"),
      verification: "APPROVED", submittedAt: new Date(), verifiedAt: new Date(), currentPlaceId: olaya?.id,
    },
  });
  console.log("Created", EMAIL, "user", user.id, "profile", p.id, p.verification);
}
main().finally(() => db.$disconnect());
