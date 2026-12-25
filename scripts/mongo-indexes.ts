// Unique indexes that only apply when the field is set. MongoDB's normal unique index treats every empty
// value as the same, so two users without a phone (or two drafts without a plate) would clash.
// Run after `prisma db push` (npm run db:indexes). Safe to re-run.
import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const PARTIAL_UNIQUE: [collection: string, field: string][] = [
  ["User", "email"],
  ["User", "phone"],
  ["User", "googleId"],
  ["DriverProfile", "plateNumber"],
];

/** Prisma can't read the output of listIndexes, so this just tries: "not found" means it is already gone. */
async function dropIndex(collection: string, name: string) {
  try {
    await db.$runCommandRaw({ dropIndexes: collection, index: name });
    console.log(`✓ old index ${name} is gone`);
  } catch (e) {
    if (!/index not found/i.test(String(e))) throw e;
  }
}

async function main() {
  for (const [collection, field] of PARTIAL_UNIQUE) {
    await db.$runCommandRaw({
      createIndexes: collection,
      indexes: [{ key: { [field]: 1 }, name: `${collection}_${field}_unique_when_set`, unique: true, partialFilterExpression: { [field]: { $type: "string" } } }],
    });
    console.log(`✓ ${collection}.${field} unique when set`);
  }
  await dropIndex("User", "User_email_key"); // from when every account had an email: it allows only one without
}

main().finally(() => db.$disconnect());
