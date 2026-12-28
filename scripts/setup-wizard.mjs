import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawnSync } from "node:child_process";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

async function ask(label, defaultValue) {
  const suffix = defaultValue ? ` [${defaultValue}]` : "";
  const answer = (await rl.question(`${label}${suffix}: `)).trim();
  return answer || defaultValue || "";
}

async function run() {
  console.log("");
  console.log("==================================================");
  console.log("   CoPlanner — Asistente de Servidor Local / LAN  ");
  console.log("==================================================");
  console.log("");
  console.log("Este asistente configura PostgreSQL local, genera tu");
  console.log("archivo .env.local y crea la base de datos con sus tablas.");
  console.log("");

  const host = await ask("Host de PostgreSQL", "localhost");
  const port = await ask("Puerto de PostgreSQL", "5432");
  const user = await ask("Usuario de PostgreSQL", "postgres");
  const password = await ask("Contraseña de PostgreSQL", "");
  const dbName = await ask("Nombre de la base de datos", "coplanner");
  const appPort = await ask("Puerto HTTP de CoPlanner para la LAN", "3000");

  rl.close();

  const encodedUser = encodeURIComponent(user);
  const encodedPass = encodeURIComponent(password);
  const auth = password ? `${encodedUser}:${encodedPass}` : encodedUser;
  const databaseUrl = `postgresql://${auth}@${host}:${port}/${encodeURIComponent(dbName)}`;
  const sessionSecret = crypto.randomBytes(32).toString("hex");

  const envContent = [
    `DATABASE_URL=${databaseUrl}`,
    `SESSION_SECRET=${sessionSecret}`,
    `PORT=${appPort}`,
    `STORAGE_DIR=./storage`,
    `COOKIE_SECURE=false`,
    "",
  ].join("\r\n");

  const envPath = path.resolve(process.cwd(), ".env.local");
  fs.writeFileSync(envPath, envContent, "utf8");
  console.log("");
  console.log(`[OK] Archivo .env.local guardado en ${envPath}`);

  console.log("[INFO] Creando base de datos (si no existe) y aplicando migraciones...");
  const mig = spawnSync(process.execPath, ["scripts/db-migrate.mjs"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });

  if (mig.status !== 0) {
    console.error("");
    console.error("[ERROR] No se pudo conectar o migrar PostgreSQL.");
    console.error("Verifica que el servicio PostgreSQL esté iniciado y la contraseña sea correcta.");
    process.exit(1);
  }

  console.log("");
  console.log("==================================================");
  console.log("  Configuración completada!");
  console.log("==================================================");
  console.log("1. Abre 'Iniciar CoPlanner.bat' para levantar el servidor.");
  console.log(`2. Para acceso desde otras PCs de la LAN, abre el puerto TCP ${appPort}`);
  console.log("   en el Firewall de Windows (PowerShell como Administrador):");
  console.log(
    `   New-NetFirewallRule -DisplayName "CoPlanner LAN" -Direction Inbound -Protocol TCP -LocalPort ${appPort} -Action Allow`
  );
  console.log(`3. Abre http://localhost:${appPort}/setup en el navegador para crear tu Admin.`);
  console.log("");
}

run().catch((err) => {
  rl.close();
  console.error("[ERROR]", err?.message || err);
  process.exit(1);
});
