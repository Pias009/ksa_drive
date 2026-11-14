import { Prisma, type PrismaClient } from "@prisma/client";

// MongoDB note: Prisma does not store optional fields that a create leaves out, and a query like
// `where: { driverId: null }` only matches documents where the field is stored as null, not missing.
// The app relies on such queries (open rides, the default fare row…), so every create here stores
// left-out optional fields as an explicit null, the same as the old SQL database did.

type Field = (typeof Prisma.dmmf.datamodel.models)[number]["fields"][number];
const models = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));

/** Optional scalar fields without a default: these get null when a create leaves them out. */
const nullable = new Map(
  Prisma.dmmf.datamodel.models.map((m) => [
    m.name,
    m.fields.filter((f) => (f.kind === "scalar" || f.kind === "enum") && !f.isRequired && !f.isList && !f.hasDefaultValue && !f.isUpdatedAt).map((f) => f.name),
  ]),
);

type Data = Record<string, unknown>;

/**
 * Fill left-out optional fields with null, also inside nested `create`s.
 * `skip` = foreign-key fields that Prisma sets itself (nested create under a parent) or that a relation in
 * the same data sets (e.g. `city: { connect }` sets cityId).
 */
function fill(model: string, data: unknown, skip: string[] = []): unknown {
  if (Array.isArray(data)) return data.map((d) => fill(model, d, skip));
  if (!data || typeof data !== "object") return data;
  const m = models.get(model);
  if (!m) return data;
  const out: Data = { ...(data as Data) };
  const setByRelation = new Set<string>(skip);
  for (const f of m.fields) {
    if (f.kind !== "object" || out[f.name] === undefined) continue;
    for (const k of f.relationFromFields ?? []) setByRelation.add(k);
    out[f.name] = nested(f, out[f.name] as Data);
  }
  for (const k of nullable.get(model) ?? []) if (out[k] === undefined && !setByRelation.has(k)) out[k] = null;
  return out;
}

/** Nested writes on a relation field: fill the child model, skipping its link back to this record. */
function nested(f: Field, w: Data): Data {
  const child = models.get(f.type);
  if (!child || !w || typeof w !== "object") return w;
  const back = child.fields.find((x) => x.kind === "object" && x.relationName === f.relationName);
  const skip = [...(back?.relationFromFields ?? [])];
  const out: Data = { ...w };
  if (out.create !== undefined) out.create = fill(f.type, out.create, skip);
  if (out.createMany && typeof out.createMany === "object") {
    const cm = out.createMany as Data;
    out.createMany = { ...cm, data: fill(f.type, cm.data, skip) };
  }
  if (out.connectOrCreate !== undefined) {
    const list = Array.isArray(out.connectOrCreate) ? out.connectOrCreate : [out.connectOrCreate];
    const filled = list.map((c: Data) => ({ ...c, create: fill(f.type, c.create, skip) }));
    out.connectOrCreate = Array.isArray(out.connectOrCreate) ? filled : filled[0];
  }
  return out;
}

export function withNullDefaults(client: PrismaClient) {
  return client.$extends({
    name: "mongo-explicit-nulls",
    query: {
      $allModels: {
        create({ model, args, query }) {
          return query({ ...args, data: fill(model, args.data) } as typeof args);
        },
        createMany({ model, args, query }) {
          return query({ ...args, data: fill(model, args.data) } as typeof args);
        },
        upsert({ model, args, query }) {
          return query({ ...args, create: fill(model, args.create) } as typeof args);
        },
      },
    },
  });
}
