// One-off, idempotent: reduce car categories to Economy / SUV / Premium.
// Nothing is deleted: old categories are disabled and their drivers moved.
//   sedan  -> premium
//   family -> suv
//   luxury -> renamed to premium
// Usage: node scripts/migrate-car-categories.js [path/to/dev.db]
// eslint-disable-next-line @typescript-eslint/no-require-imports
const Database = require("better-sqlite3");

const file = process.argv[2] || "prisma/dev.db";
const db = new Database(file);
const byKey = (k) => db.prepare("SELECT id FROM CarCategory WHERE key = ?").get(k);

db.transaction(() => {
  // Premium: reuse the old "luxury" row if present, otherwise create one.
  if (!byKey("premium")) {
    if (byKey("luxury")) {
      db.prepare("UPDATE CarCategory SET key='premium', name='Premium', minSeats=4, multiplier=1.8 WHERE key='luxury'").run();
    } else {
      db.prepare("INSERT INTO CarCategory (id, key, name, minSeats, multiplier, enabled, sort) VALUES (?, 'premium', 'Premium', 4, 1.8, 1, 3)")
        .run("cat_premium_" + Date.now().toString(36));
    }
  }
  db.prepare("UPDATE CarCategory SET name='Economy', enabled=1, sort=1 WHERE key='economy'").run();
  db.prepare("UPDATE CarCategory SET name='SUV', enabled=1, sort=2 WHERE key='suv'").run();
  db.prepare("UPDATE CarCategory SET enabled=1, sort=3 WHERE key='premium'").run();

  const move = { sedan: "premium", family: "suv" };
  for (const [from, to] of Object.entries(move)) {
    const a = byKey(from), b = byKey(to);
    if (a && b) db.prepare("UPDATE DriverProfile SET categoryId = ? WHERE categoryId = ?").run(b.id, a.id);
  }
  db.prepare("UPDATE CarCategory SET enabled=0 WHERE key NOT IN ('economy','suv','premium')").run();
})();

console.log(db.prepare("SELECT key, name, multiplier, enabled FROM CarCategory ORDER BY sort").all());
