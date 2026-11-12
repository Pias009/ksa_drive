// One-off, idempotent: car categories are Economy / Business / SUV (large: GMC, vans).
// Nothing is deleted: old categories are disabled and their drivers moved; rides keep their category row.
//   premium -> renamed to business (keeps its rides and drivers)
//   luxury  -> renamed to business (if there was never a premium row)
//   sedan   -> business
//   family  -> suv
// Usage: node scripts/migrate-car-categories.js [path/to/dev.db]
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Database = require("better-sqlite3");

const file = process.argv[2] || "prisma/dev.db";
const db = new Database(file);
const byKey = (k) => db.prepare("SELECT id FROM CarCategory WHERE key = ?").get(k);

db.transaction(() => {
  // Business: reuse the old "premium" (or "luxury") row if present, otherwise create one.
  if (!byKey("business")) {
    const from = byKey("premium") ? "premium" : byKey("luxury") ? "luxury" : null;
    if (from) db.prepare("UPDATE CarCategory SET key='business' WHERE key=?").run(from);
    else
      db.prepare("INSERT INTO CarCategory (id, key, name, minSeats, multiplier, enabled, sort) VALUES (?, 'business', 'Business', 4, 1.8, 1, 2)")
        .run("cat_business_" + Date.now().toString(36));
  }
  if (!byKey("suv")) {
    db.prepare("INSERT INTO CarCategory (id, key, name, minSeats, multiplier, enabled, sort) VALUES (?, 'suv', 'SUV', 7, 1.6, 1, 3)")
      .run("cat_suv_" + Date.now().toString(36));
  }
  db.prepare("UPDATE CarCategory SET name='Economy', minSeats=4, enabled=1, sort=1 WHERE key='economy'").run();
  db.prepare("UPDATE CarCategory SET name='Business', minSeats=4, enabled=1, sort=2 WHERE key='business'").run();
  db.prepare("UPDATE CarCategory SET name='SUV', minSeats=7, enabled=1, sort=3 WHERE key='suv'").run();

  const move = { sedan: "business", luxury: "business", family: "suv" };
  for (const [from, to] of Object.entries(move)) {
    const a = byKey(from), b = byKey(to);
    if (a && b) db.prepare("UPDATE DriverProfile SET categoryId = ? WHERE categoryId = ?").run(b.id, a.id);
  }
  db.prepare("UPDATE CarCategory SET enabled=0 WHERE key NOT IN ('economy','business','suv')").run();
})();

console.log(db.prepare("SELECT key, name, minSeats, multiplier, enabled, sort FROM CarCategory ORDER BY enabled DESC, sort").all());
