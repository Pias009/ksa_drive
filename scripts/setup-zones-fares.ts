// One-off, safe to re-run: fills the service-zone and fare tables with starting values (see prisma/zones-fares.ts).
import "dotenv/config";
import { withNullDefaults } from "../lib/prisma-nulls";
import { PrismaClient } from "@prisma/client";
import { setupZonesAndFares } from "../prisma/zones-fares";

const db = withNullDefaults(new PrismaClient()); // DATABASE_URL (MongoDB) from .env; empty fields stored as null
setupZonesAndFares(db).finally(() => db.$disconnect());
