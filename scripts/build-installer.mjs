import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const STAGE_DIR = path.join(ROOT, "dist-installer", "stage");
const STANDALONE_DIR = path.join(ROOT, ".next", "standalone");
const STATIC_DIR = path.join(ROOT, ".next", "static");
const PUBLIC_DIR = path.join(ROOT, "public");

function run(cmd, args, cwd = ROOT) {
  console.log(`[build:installer] > ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32" && cmd.endsWith(".cmd"),
  });
  if (res.status !== 0) {
    throw new Error(`El comando falló (${cmd} ${args.join(" ")}), código ${res.status ?? 1}`);
  }
}

function copyDir(src, dst) {
  if (!fs.existsSync(src)) return false;
  fs.cpSync(src, dst, { recursive: true, force: true });
  return true;
}

function ensurePgModulesForMigrate() {
  const targetNodeModules = path.join(STAGE_DIR, "node_modules");
  const rootNodeModules = path.join(ROOT, "node_modules");
  if (!fs.existsSync(rootNodeModules)) return;

  // Dependencias directas e indirectas de `pg` usadas por scripts/db-migrate.mjs
  const pgPackages = [
    "pg",
    "pg-cloudflare",
    "pg-connection-string",
    "pg-int8",
    "pg-pool",
    "pg-protocol",
    "pg-types",
    "pgpass",
    "postgres-array",
    "postgres-bytea",
    "postgres-date",
    "postgres-interval",
    "split2",
    "xtend",
  ];

  for (const pkgName of pgPackages) {
    const src = path.join(rootNodeModules, pkgName);
    const dst = path.join(targetNodeModules, pkgName);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.cpSync(src, dst, { recursive: true, force: true });
    }
  }
}

function findIscc() {
  const pathCheck = spawnSync("where", ["iscc"], { encoding: "utf8" });
  if (pathCheck.status === 0 && pathCheck.stdout.trim()) {
    return pathCheck.stdout.trim().split(/\r?\n/)[0];
  }
  const candidates = [
    "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe",
    "C:\\Program Files\\Inno Setup 6\\ISCC.exe",
    path.join(process.env.LOCALAPPDATA || "", "Programs", "Inno Setup 6", "ISCC.exe"),
  ];
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return null;
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const version = pkg.version || "0.1.0";
  console.log(`[build:installer] Empaquetando CoPlanner v${version}...`);

  // 1. Generar ícono corporativo multi-resolución
  run(process.execPath, [path.join(ROOT, "scripts", "generate-ico.mjs")]);

  // 2. Compilar Next.js en modo standalone
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  run(npmCmd, ["run", "build"]);

  if (!fs.existsSync(STANDALONE_DIR)) {
    throw new Error("No se generó .next/standalone. Verifica output: 'standalone' en next.config.ts.");
  }

  // 3. Preparar carpeta de staging limpia
  console.log("[build:installer] Preparando dist-installer/stage...");
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  copyDir(STANDALONE_DIR, STAGE_DIR);
  copyDir(STATIC_DIR, path.join(STAGE_DIR, ".next", "static"));
  copyDir(PUBLIC_DIR, path.join(STAGE_DIR, "public"));
  copyDir(path.join(ROOT, "db", "migrations"), path.join(STAGE_DIR, "db", "migrations"));

  // Scripts del servidor y migraciones
  const stageScripts = path.join(STAGE_DIR, "scripts");
  fs.mkdirSync(stageScripts, { recursive: true });
  for (const file of [
    "lan-server.mjs",
    "db-migrate.mjs",
    "mdns-protocol.mjs",
    "mdns-responder.mjs",
  ]) {
    fs.copyFileSync(path.join(ROOT, "scripts", file), path.join(stageScripts, file));
  }

  // Runtime de bandeja y provisionamiento
  copyDir(path.join(ROOT, "installer", "runtime"), path.join(STAGE_DIR, "runtime"));
  const stageInstaller = path.join(STAGE_DIR, "installer");
  fs.mkdirSync(stageInstaller, { recursive: true });
  for (const file of ["provision.ps1", "uninstall-cleanup.ps1"]) {
    fs.copyFileSync(path.join(ROOT, "installer", file), path.join(stageInstaller, file));
  }
  const stageAssets = path.join(STAGE_DIR, "assets");
  fs.mkdirSync(stageAssets, { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, "installer", "assets", "coplanner.ico"),
    path.join(stageAssets, "coplanner.ico")
  );

  // Asegurar que `pg` y sus subdependencias existan para `scripts/db-migrate.mjs`
  ensurePgModulesForMigrate();

  // 4. Verificar que Inno Setup 6 esté instalado y compilar el .exe
  const iscc = findIscc();
  if (!iscc) {
    console.warn("");
    console.warn("[AVISO] Inno Setup 6 (ISCC.exe) no está instalado en este equipo.");
    console.warn("        La carpeta dist-installer/stage/ quedó lista.");
    console.warn("        Instálalo con: winget install --id JRSoftware.InnoSetup -e");
    console.warn("        Y vuelve a ejecutar: npm run build:installer");
    process.exitCode = 1;
    return;
  }

  const issPath = path.join(ROOT, "installer", "CoPlanner.iss");
  run(iscc, [`/DAppVersion=${version}`, issPath]);

  const exePath = path.join(ROOT, "dist-installer", `CoPlanner-Setup-${version}.exe`);
  if (fs.existsSync(exePath)) {
    const sizeMB = (fs.statSync(exePath).size / (1024 * 1024)).toFixed(2);
    console.log("");
    console.log(`[build:installer] LISTO: ${exePath} (${sizeMB} MB)`);
  }
}

main();
