import "server-only";
import { PrismaClient } from "@prisma/client";

// One client per server process. DATABASE_URL points at the PostgreSQL database (see .env.example).
const make = () => new PrismaClient();
const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof make> };

export const db = globalForPrisma.prisma ?? make();

globalForPrisma.prisma = db;
