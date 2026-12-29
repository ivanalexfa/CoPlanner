import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Client } = pg;

const APP_DIR = path.resolve(import.meta.dirname, "..");
const DATA_DIR = process.env.COPLANNER_DATA_DIR
  ? path.resolve(process.env.COPLANNER_DATA_DIR)
  : process.cwd();

function loadEnvFiles() {
  const candidates = Array.from(
    new Set([
      path.join(DATA_DIR, ".env.local"),
      path.join(DATA_DIR, ".env"),
      path.join(process.cwd(), ".env.local"),
      path.join(process.cwd(), ".env"),
      path.join(APP_DIR, ".env.local"),
      path.join(APP_DIR, ".env"),
    ])
  );
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

function getDbNameFromUrl(connectionString) {
  const url = new URL(connectionString);
  return decodeURIComponent(url.pathname.replace(/^\//, "")) || "coplanner";
}

function getMaintenanceUrl(connectionString) {
  const url = new URL(connectionString);
  url.pathname = "/postgres";
  return url.toString();
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

async function ensureDatabaseExists(connectionString) {
  const dbName = getDbNameFromUrl(connectionString);
  const testClient = new Client({ connectionString });
  try {
    await testClient.connect();
    await testClient.end();
    return;
  } catch (err) {
    await testClient.end().catch(() => undefined);
    if (err?.code !== "3D000") {
      throw err;
    }
  }

  console.log(`[db:migrate] Base de datos "${dbName}" no existe. Creándola automáticamente...`);
  const maintClient = new Client({ connectionString: getMaintenanceUrl(connectionString) });
  await maintClient.connect();
  try {
    await maintClient.query(`CREATE DATABASE ${quoteIdent(dbName)}`);
    console.log(`[db:migrate] Base de datos "${dbName}" creada.`);
  } finally {
    await maintClient.end();
  }
}

async function checkConnectionOnly(connectionString) {
  const testClient = new Client({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    await testClient.connect();
    await testClient.end();
    console.log("[db:migrate] CHECK OK: conexión establecida con la base de datos.");
    return;
  } catch (err) {
    await testClient.end().catch(() => undefined);
    if (err?.code !== "3D000") {
      throw err;
    }
  }
  const maintClient = new Client({
    connectionString: getMaintenanceUrl(connectionString),
    connectionTimeoutMillis: 5000,
  });
  await maintClient.connect();
  await maintClient.end();
  console.log("[db:migrate] CHECK OK: servidor PostgreSQL accesible (la BD se creará al migrar).");
}

async function run() {
  const checkOnly = process.argv.includes("--check-only");
  loadEnvFiles();
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("[db:migrate] Falta DATABASE_URL en .env.local");
    process.exit(1);
  }

  if (checkOnly) {
    await checkConnectionOnly(databaseUrl);
    return;
  }

  await ensureDatabaseExists(databaseUrl);

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const appliedRes = await client.query("SELECT filename FROM public.schema_migrations");
    const applied = new Set(appliedRes.rows.map((r) => r.filename));

    const migrationsDir = path.resolve(APP_DIR, "db", "migrations");
    if (!fs.existsSync(migrationsDir)) {
      console.log("[db:migrate] No existe la carpeta db/migrations.");
      return;
    }

    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`[db:migrate] Aplicando ${file}...`);
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO public.schema_migrations (filename) VALUES ($1)",
          [file]
        );
        await client.query("COMMIT");
        count++;
        console.log(`[db:migrate] OK: ${file}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`Error en migración ${file}: ${err.message}`);
      }
    }

    if (count === 0) {
      console.log("[db:migrate] Base de datos al día (sin migraciones pendientes).");
    } else {
      console.log(`[db:migrate] Listo: ${count} migración(es) aplicada(s).`);
    }
  } finally {
    await client.end();
  }
}

run().catch((err) => {
  console.error("[db:migrate] ERROR:", err?.message || err);
  process.exit(1);
});
