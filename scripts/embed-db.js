const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const dbPath = path.join(process.cwd(), "prisma", "dev.db");
const outPath = path.join(process.cwd(), "lib", "embedded-db.ts");

if (fs.existsSync(dbPath)) {
  const raw = fs.readFileSync(dbPath);
  const compressed = zlib.gzipSync(raw, { level: 9 });
  const b64 = compressed.toString("base64");
  const tsContent = `// Auto-generated fallback SQLite database bundle
export const EMBEDDED_DB_GZIP_BASE64 = ${JSON.stringify(b64)};
`;
  fs.writeFileSync(outPath, tsContent, "utf8");
  console.log(`✓ Embedded ${raw.length} bytes of dev.db into ${outPath} (${b64.length} chars base64)`);
} else {
  console.warn("prisma/dev.db not found, skipping embed-db.");
}

