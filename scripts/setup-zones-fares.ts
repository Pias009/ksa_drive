// One-off, safe to re-run: fills the service-zone and fare tables with starting values (see prisma/zones-fares.ts).
import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../lib/generated/prisma/client";
import { setupZonesAndFares } from "../prisma/zones-fares";

const db = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" }) });
setupZonesAndFares(db).finally(() => db.$disconnect());
