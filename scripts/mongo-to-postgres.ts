// One-off: copy every record from the old MongoDB (MONGO_URL) into PostgreSQL (DATABASE_URL).
// MongoDB is only read. A full JSON export is saved to backups/ first, including anything PostgreSQL has no column for.
// Run `npx prisma migrate deploy` first. The target must be empty; `--fresh` empties it before copying.
import "dotenv/config";
import fs from "node:fs/promises";
import { MongoClient } from "mongodb";
import { Prisma, PrismaClient } from "@prisma/client";

type Row = Record<string, unknown>;
type Model = (typeof Prisma.dmmf.datamodel.models)[number];
type Delegate = {
  count: () => Promise<number>;
  createMany: (a: { data: Row[] }) => Promise<{ count: number }>;
  update: (a: { where: Row; data: Row }) => Promise<unknown>;
};

const db = new PrismaClient();
const delegate = (m: Model) => (db as unknown as Record<string, Delegate>)[m.name[0].toLowerCase() + m.name.slice(1)];
const idOf = (m: Model) => m.fields.find((f) => f.isId)!.name;
/** Foreign keys of a model: column, parent model, and whether the column must be filled. */
const links = (m: Model) =>
  m.fields
    .filter((f) => f.kind === "object" && f.relationFromFields?.length)
    .map((f) => ({ column: f.relationFromFields![0], parent: f.type, required: f.isRequired }));

/** Parents before children, following the required links only (optional ones are filled in afterwards). */
function inOrder(models: readonly Model[]) {
  const done = new Set<string>();
  const out: Model[] = [];
  const visit = (m: Model) => {
    if (done.has(m.name)) return;
    done.add(m.name);
    for (const l of links(m)) if (l.required) visit(models.find((x) => x.name === l.parent)!);
    out.push(m);
  };
  models.forEach(visit);
  return out;
}

async function main() {
  const url = process.env.MONGO_URL;
  if (!url) throw new Error("Set MONGO_URL to the old MongoDB connection string.");
  const models = inOrder(Prisma.dmmf.datamodel.models);

  const mongo = await MongoClient.connect(url);
  const source = mongo.db();
  const raw: Record<string, Row[]> = {};
  for (const { name } of await source.listCollections().toArray()) raw[name] = (await source.collection(name).find().toArray()) as unknown as Row[];
  await mongo.close();

  await fs.mkdir("backups", { recursive: true, mode: 0o700 });
  const file = `backups/mongo-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await fs.writeFile(file, JSON.stringify(raw), { mode: 0o600 });
  console.log(`Saved the full MongoDB export to ${file}`);

  if (process.argv.includes("--fresh")) {
    await db.$executeRawUnsafe(`TRUNCATE ${models.map((m) => `"${m.dbName ?? m.name}"`).join(", ")} CASCADE`);
  } else {
    for (const m of models) if ((await delegate(m).count()) > 0) throw new Error(`PostgreSQL already has ${m.name} rows. Use --fresh to empty it first.`);
  }

  const known = new Set(models.map((m) => m.dbName ?? m.name));
  for (const [name, rows] of Object.entries(raw)) if (!known.has(name) && rows.length) console.log(`! ${name}: ${rows.length} records have no table (kept in the export only)`);

  const ids = new Map<string, Set<unknown>>(); // model → ids that made it into PostgreSQL
  const later: { model: Model; id: unknown; data: Row }[] = []; // optional links and updatedAt
  let problems = 0;

  for (const m of models) {
    const rows = raw[m.dbName ?? m.name] ?? [];
    const columns = m.fields.filter((f) => f.kind === "scalar" || f.kind === "enum");
    const idName = idOf(m);
    const data: Row[] = [];
    for (const doc of rows) {
      const src: Row = { ...doc, [idName]: String(doc._id) };
      const out: Row = {};
      for (const f of columns) {
        const v = src[f.name];
        if (v === undefined || v === null) continue; // empty: NULL, or the column's default
        out[f.name] = f.type === "DateTime" ? new Date(v as string) : v;
      }
      const missing = links(m).find((l) => l.required && !ids.get(l.parent)?.has(out[l.column]));
      if (missing) {
        console.log(`! ${m.name} ${out[idName]}: its ${missing.parent} no longer exists, not copied (kept in the export)`);
        problems++;
        continue;
      }
      data.push(out);
    }
    ids.set(m.name, new Set(data.map((d) => d[idName])));

    const optional = links(m).filter((l) => !l.required);
    for (const row of data) {
      const after: Row = {};
      for (const l of optional) {
        if (row[l.column] === undefined) continue;
        after[l.column] = row[l.column];
        delete row[l.column];
      }
      if (Object.keys(after).length) later.push({ model: m, id: row[idName], data: { ...after, ...(row.updatedAt ? { updatedAt: row.updatedAt } : {}) } });
    }

    let copied = 0;
    for (let i = 0; i < data.length; i += 500) copied += (await delegate(m).createMany({ data: data.slice(i, i + 500) })).count;
    console.log(`✓ ${m.name}: ${copied}/${rows.length}`);
  }

  for (const { model, id, data } of later) {
    for (const l of links(model)) {
      if (data[l.column] === undefined || ids.get(l.parent)?.has(data[l.column])) continue;
      console.log(`! ${model.name} ${id}: ${l.column} points to a missing ${l.parent}, left empty`);
      delete data[l.column];
      problems++;
    }
    await delegate(model).update({ where: { [idOf(model)]: id }, data });
  }

  console.log(problems ? `Done, with ${problems} broken links listed above.` : "Done. Every record was copied.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
