// One-off, safe to re-run: fills the service-zone and fare tables with starting values (see prisma/zones-fares.ts).
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { setupZonesAndFares } from "../prisma/zones-fares";

const db = new PrismaClient();
setupZonesAndFares(db).finally(() => db.$disconnect());
