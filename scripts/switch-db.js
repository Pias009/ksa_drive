const fs = require("node:fs");
const path = require("node:path");
const { execSync } = require("node:child_process");

const schemaPath = path.join(process.cwd(), "prisma", "schema.prisma");
const target = process.argv[2]?.toLowerCase();

if (target !== "postgres" && target !== "postgresql" && target !== "sqlite") {
  console.error("Usage: node scripts/switch-db.js [postgres|sqlite]");
  process.exit(1);
}

const provider = target === "sqlite" ? "sqlite" : "postgresql";
let schema = fs.readFileSync(schemaPath, "utf8");

schema = schema.replace(/provider\s*=\s*"(sqlite|postgresql)"/, `provider = "${provider}"`);
fs.writeFileSync(schemaPath, schema, "utf8");

console.log(`✓ Switched prisma/schema.prisma datasource provider to: ${provider}`);
console.log("Generating Prisma client…");
execSync("npx prisma generate", { stdio: "inherit" });
console.log("✓ Done.");
