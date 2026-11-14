// One-off: copy every row from the old SQLite file (SQLITE_URL, default prisma/dev.db) into MongoDB (DATABASE_URL).
// Field types come from the Prisma schema, so booleans and dates are converted correctly. Empty values are stored as
// null (see lib/prisma-nulls.ts). Re-running skips collections that already have data; `--fresh` empties them first.
import "dotenv/config";
import Database from "better-sqlite3";
import { Prisma, PrismaClient } from "@prisma/client";

const file = (process.env.SQLITE_URL ?? "file:./prisma/dev.db").replace(/^file:/, "");
const sqlite = new Database(file, { readonly: true });
const db = new PrismaClient();

function convert(type: string, v: unknown) {
  if (v === null || v === undefined) return null;
  switch (type) {
    case "Boolean":
      return v === 1 || v === true || v === "1" || v === "true";
    case "DateTime":
      return new Date(typeof v === "string" && /^\d+$/.test(v) ? Number(v) : (v as string | number));
    case "Int":
      return Math.trunc(Number(v));
    case "Float":
      return Number(v);
    default:
      return v;
  }
}

async function main() {
  if (process.argv.includes("--fresh")) {
    // raw delete: Prisma's relation checks would refuse to empty parents before children
    for (const m of Prisma.dmmf.datamodel.models) await db.$runCommandRaw({ delete: m.dbName ?? m.name, deletes: [{ q: {}, limit: 0 }] });
    console.log("emptied all collections");
  }
  const tables = new Set((sqlite.prepare("select name from sqlite_master where type='table'").all() as { name: string }[]).map((t) => t.name));
  for (const model of Prisma.dmmf.datamodel.models) {
    if (!tables.has(model.name)) {
      console.log(`- ${model.name}: no table in SQLite, skipped`);
      continue;
    }
    const delegate = (db as unknown as Record<string, { count: () => Promise<number>; createMany: (a: { data: object[] }) => Promise<{ count: number }> }>)[
      model.name[0].toLowerCase() + model.name.slice(1)
    ];
    if ((await delegate.count()) > 0) {
      console.log(`= ${model.name}: already has data, skipped`);
      continue;
    }
    const scalars = model.fields.filter((f) => f.kind === "scalar" || f.kind === "enum");
    const rows = sqlite.prepare(`select * from "${model.name}"`).all() as Record<string, unknown>[];
    const data = rows.map((r) => {
      const out: Record<string, unknown> = {};
      for (const f of scalars) {
        if (!(f.name in r)) continue; // column not in the old file: let the schema default apply
        out[f.name] = convert(f.kind === "enum" ? "String" : f.type, r[f.name]);
      }
      return out;
    });
    let n = 0;
    for (let i = 0; i < data.length; i += 500) n += (await delegate.createMany({ data: data.slice(i, i + 500) })).count;
    console.log(`✓ ${model.name}: ${n}/${rows.length}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
