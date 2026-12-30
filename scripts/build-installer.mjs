import crypto from "node:crypto";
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

const SKIP_DIRS = new Set([
  "node_modules",
  "test",
  "tests",
  "__tests__",
  "example",
  "examples",
  "doc",
  "docs",
  ".github",
  "benchmark",
  "bench",
]);

const SKIP_FILES = new Set([
  ".travis.yml",
  ".npmignore",
  ".editorconfig",
  ".gitattributes",
  "tsconfig.json",
]);

function shouldCopyPackageEntry(relFromPkg, isDir, pkgName) {
  const base = path.basename(relFromPkg);
  const lower = base.toLowerCase();

  if (isDir) {
    if (SKIP_DIRS.has(base)) return false;
    // Omitir bundles de navegador de exceljs (no usados en Node.js y pesan varios MB)
    if (pkgName === "exceljs" && relFromPkg === "dist") return false;
    return true;
  }

  if (SKIP_FILES.has(base)) return false;
  if (lower.startsWith(".eslintrc") || lower.startsWith(".nycrc")) return false;
  if (lower.startsWith("eslint.config.")) return false;
  if (
    lower.startsWith("license") ||
    lower.startsWith("readme") ||
    lower.startsWith("changelog") ||
    lower.startsWith("history")
  ) {
    return false;
  }
  if (
    lower.endsWith(".d.ts") ||
    lower.endsWith(".d.mts") ||
    lower.endsWith(".d.cts") ||
    lower.endsWith(".map") ||
    lower.endsWith(".md") ||
    lower.endsWith(".markdown")
  ) {
    return false;
  }
  return true;
}

function copyPackageRuntimeFiles(srcDir, dstDir, pkgName, relBase = "") {
  if (!fs.existsSync(srcDir)) return;
  fs.mkdirSync(dstDir, { recursive: true });

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const rel = relBase ? path.join(relBase, entry.name) : entry.name;
    const isDir = entry.isDirectory();
    if (!shouldCopyPackageEntry(rel, isDir, pkgName)) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (isDir) {
      copyPackageRuntimeFiles(srcPath, dstPath, pkgName, rel);
    } else if (!fs.existsSync(dstPath)) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function resolvePackageDir(pkgName, fromPkgDir, rootNodeModules) {
  let cursor = fromPkgDir;
  while (true) {
    const candidate = path.join(cursor, "node_modules", pkgName);
    if (fs.existsSync(path.join(candidate, "package.json"))) {
      return candidate;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor || path.resolve(cursor) === path.resolve(ROOT)) {
      break;
    }
    cursor = parent;
  }

  const rootCandidate = path.join(rootNodeModules, pkgName);
  if (fs.existsSync(path.join(rootCandidate, "package.json"))) {
    return rootCandidate;
  }
  return null;
}

function ensureExternalServerPackages(packageNames = ["exceljs", "pg"]) {
  const rootNodeModules = path.join(ROOT, "node_modules");
  const stageNodeModules = path.join(STAGE_DIR, "node_modules");
  if (!fs.existsSync(rootNodeModules)) return;

  const visited = new Set();

  function visit(pkgName, fromPkgDir) {
    const resolved = resolvePackageDir(pkgName, fromPkgDir, rootNodeModules);
    if (!resolved) return;

    const realDir = fs.realpathSync(resolved);
    if (visited.has(realDir)) return;
    visited.add(realDir);

    const relFromRootNM = path.relative(rootNodeModules, realDir);
    if (relFromRootNM.startsWith("..")) return;

    const dstDir = path.join(stageNodeModules, relFromRootNM);
    copyPackageRuntimeFiles(realDir, dstDir, pkgName);

    const pkgJsonPath = path.join(realDir, "package.json");
    if (!fs.existsSync(pkgJsonPath)) return;
    const meta = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
    const deps = Object.keys({
      ...(meta.dependencies || {}),
      ...(meta.optionalDependencies || {}),
    });
    for (const dep of deps) {
      visit(dep, realDir);
    }
  }

  for (const pkgName of packageNames) {
    visit(pkgName, ROOT);
  }
  console.log(
    `[build:installer] Dependencias externas verificadas (${packageNames.join(", ")}): ${visited.size} paquetes.`
  );
}

function verifyStagedRuntime() {
  console.log("[build:installer] Verificando runtime staged (pg + exceljs)...");
  const checkScript = `
    (async () => {
      require("pg");
      const ExcelJS = require("exceljs");
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("Verificacion");
      ws.addRow(["CoPlanner", "OK"]);
      const buf = await wb.xlsx.writeBuffer();
      const bytes = Buffer.from(buf);
      if (bytes.length <= 1000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
        throw new Error("Buffer XLSX inválido generado en stage (len=" + bytes.length + ")");
      }
      console.log("[build:installer] Smoke runtime OK (XLSX " + bytes.length + " bytes).");
    })().catch((err) => {
      console.error("[build:installer] Smoke runtime FALLO:", err);
      process.exit(1);
    });
  `;
  const res = spawnSync(process.execPath, ["-e", checkScript], {
    cwd: STAGE_DIR,
    stdio: "inherit",
  });
  if (res.status !== 0) {
    throw new Error(
      `La verificación de runtime en dist-installer/stage falló (código ${res.status ?? 1}).`
    );
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function buildPortablePackage(version) {
  const distDir = path.join(ROOT, "dist-installer");
  const portableStage = path.join(distDir, "portable-stage");
  const zipPath = path.join(distDir, `CoPlanner-Portable-${version}.zip`);
  const standaloneInstallPs1 = path.join(distDir, "install.ps1");
  const sumsPath = path.join(distDir, "SHA256SUMS.txt");

  console.log(`[build:portable] Preparando paquete portable v${version}...`);
  fs.rmSync(portableStage, { recursive: true, force: true });
  fs.mkdirSync(portableStage, { recursive: true });

  copyDir(STAGE_DIR, path.join(portableStage, "app"));
  fs.copyFileSync(
    path.join(ROOT, "installer", "install.ps1"),
    path.join(portableStage, "install.ps1")
  );
  fs.copyFileSync(
    path.join(ROOT, "installer", "Install-CoPlanner.cmd"),
    path.join(portableStage, "Install-CoPlanner.cmd")
  );
  fs.copyFileSync(
    path.join(ROOT, "installer", "Uninstall-CoPlanner.ps1"),
    path.join(portableStage, "Uninstall-CoPlanner.ps1")
  );

  const readmeLines = [
    `CoPlanner v${version} - Instalador Portable para Windows 10/11 (x64)`,
    "================================================================",
    "",
    "Este paquete no incluye un archivo .exe sin firmar: utiliza unicamente",
    "herramientas oficiales firmadas (powershell.exe, node.exe, PostgreSQL).",
    "",
    "OPCION A - Instalacion directa en 1 comando (recomendada en Windows 11):",
    "  1. Abre PowerShell como Administrador.",
    "  2. Ejecuta:",
    "     irm https://github.com/ivanalexfa/CoPlanner/releases/latest/download/install.ps1 | iex",
    "  El asistente descarga este ZIP, verifica su hash SHA-256 y abre la ventana de instalacion.",
    "",
    "OPCION B - Instalacion manual desde este ZIP:",
    "  1. Antes de extraer el ZIP, haz clic derecho -> Propiedades -> marca 'Desbloquear' -> Aceptar.",
    "  2. Extrae todo el contenido en una carpeta temporal.",
    "  3. Haz clic derecho en Install-CoPlanner.cmd -> Ejecutar como administrador.",
    "",
    "Desinstalacion:",
    "  Disponible desde Configuracion -> Aplicaciones -> CoPlanner,",
    "  o ejecutando installer\\Uninstall-CoPlanner.ps1 dentro de la carpeta instalada.",
    "",
  ];
  fs.writeFileSync(
    path.join(portableStage, "LEEME-INSTALACION.txt"),
    readmeLines.join("\r\n"),
    "utf8"
  );

  fs.rmSync(zipPath, { force: true });
  const psStage = portableStage.replace(/'/g, "''");
  const psZip = zipPath.replace(/'/g, "''");
  const zipCmd = `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${psStage}', '${psZip}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`;
  if (process.platform === "win32") {
    run("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", zipCmd]);
  } else {
    run("zip", ["-r", "-q", zipPath, "."], portableStage);
  }

  fs.copyFileSync(path.join(ROOT, "installer", "install.ps1"), standaloneInstallPs1);

  const zipName = path.basename(zipPath);
  const zipHash = sha256File(zipPath);
  const ps1Hash = sha256File(standaloneInstallPs1);
  fs.writeFileSync(
    sumsPath,
    `${zipHash}  ${zipName}\n${ps1Hash}  install.ps1\n`,
    "ascii"
  );

  const sizeMB = (fs.statSync(zipPath).size / (1024 * 1024)).toFixed(2);
  console.log("");
  console.log(`[build:portable] LISTO: ${zipPath} (${sizeMB} MB)`);
  console.log(`[build:portable] SHA-256 ${zipName}: ${zipHash}`);
  console.log(`[build:portable] SHA-256 install.ps1: ${ps1Hash}`);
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
  for (const file of ["provision.ps1", "uninstall-cleanup.ps1", "Uninstall-CoPlanner.ps1"]) {
    fs.copyFileSync(path.join(ROOT, "installer", file), path.join(stageInstaller, file));
  }
  const stageAssets = path.join(STAGE_DIR, "assets");
  fs.mkdirSync(stageAssets, { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, "installer", "assets", "coplanner.ico"),
    path.join(stageAssets, "coplanner.ico")
  );

  // Asegurar grafo completo de dependencias externas (`exceljs` y `pg`) y probar en Node.js
  ensureExternalServerPackages(["exceljs", "pg"]);
  verifyStagedRuntime();

  if (process.argv.includes("--portable")) {
    buildPortablePackage(version);
    return;
  }

  if (process.argv.includes("--stage-only")) {
    console.log(`[build:installer] Staging listo en ${STAGE_DIR} (--stage-only).`);
    return;
  }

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
