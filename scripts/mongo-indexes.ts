// Unique indexes that only apply when the field is set. MongoDB's normal unique index treats every empty
// value as the same, so two users without a phone (or two drafts without a plate) would clash.
// Run after `prisma db push` (npm run db:indexes). Safe to re-run.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const PARTIAL_UNIQUE: [collection: string, field: string][] = [
  ["User", "phone"],
  ["User", "googleId"],
  ["DriverProfile", "plateNumber"],
];

async function main() {
  for (const [collection, field] of PARTIAL_UNIQUE) {
    await db.$runCommandRaw({
      createIndexes: collection,
      indexes: [{ key: { [field]: 1 }, name: `${collection}_${field}_unique_when_set`, unique: true, partialFilterExpression: { [field]: { $type: "string" } } }],
    });
    console.log(`✓ ${collection}.${field} unique when set`);
  }
}

main().finally(() => db.$disconnect());
