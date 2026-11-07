import "server-only";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { EMBEDDED_DB_GZIP_BASE64 } from "@/lib/embedded-db";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";

  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    return url;
  }

  // On Vercel / serverless: ensure seeded dev.db exists in writable /tmp/dev.db
  if (process.env.VERCEL) {
    const tmpDb = "/tmp/dev.db";
    try {
      const stat = fs.existsSync(tmpDb) ? fs.statSync(tmpDb) : null;
      if (!stat || stat.size < 100000) {
        // First try the standard filesystem path
        const bundledDb = path.join(process.cwd(), "prisma", "dev.db");
        if (fs.existsSync(bundledDb)) {
          const candStat = fs.statSync(bundledDb);
          if (candStat.size > 100000) {
            fs.copyFileSync(bundledDb, tmpDb);
          }
        }

        // If not copied or still smaller than seed, extract embedded SQLite DB
        const currentStat = fs.existsSync(tmpDb) ? fs.statSync(tmpDb) : null;
        if (!currentStat || currentStat.size < 100000) {
          const buffer = zlib.gunzipSync(Buffer.from(EMBEDDED_DB_GZIP_BASE64, "base64"));
          fs.writeFileSync(tmpDb, buffer);
        }
      }
      return `file:${tmpDb}`;
    } catch (e) {
      console.error("[lib/db] Failed to prepare SQLite database in /tmp:", e);
    }
  }

  return url;
}

function createClient() {
  const url = getDatabaseUrl();

  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    const pool = new Pool({ connectionString: url });
    const adapter = new PrismaPg(pool);
    return new PrismaClient({ adapter });
  }

  const adapter = new PrismaBetterSqlite3({ url });
  return new PrismaClient({ adapter });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
