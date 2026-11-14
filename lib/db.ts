import "server-only";
import { PrismaClient } from "@prisma/client";
import { withNullDefaults } from "@/lib/prisma-nulls";

// One client per server process. DATABASE_URL points at MongoDB Atlas (see .env / Vercel env vars).
// Data is permanent and shared by every server instance (the old per-instance SQLite copy in /tmp is gone).
const make = () => withNullDefaults(new PrismaClient());
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof make> };

export const db = globalForPrisma.prisma ?? make();

globalForPrisma.prisma = db;
