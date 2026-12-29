import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const STAGE_DIR = path.join(ROOT, "dist-installer", "stage");
const DEFAULT_TARGET = path.join(process.env.ProgramFiles || "C:\\Program Files", "CoPlanner");
const DEFAULT_DATA_DIR = path.join(process.env.ProgramData || "C:\\ProgramData", "CoPlanner");

function parseArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  return null;
}

function run(cmd, args, opts = {}) {
  console.log(`[update:local] > ${cmd} ${args.join(" ")}`);
  const res = spawnSync(cmd, args, {
    stdio: "inherit",
    ...opts,
  });
  if (res.status !== 0) {
    throw new Error(`El comando falló (${cmd}), código ${res.status ?? 1}`);
  }
}

function main() {
  if (process.platform !== "win32") {
    throw new Error("Este script solo está soportado en Windows.");
  }

  const targetDir = parseArg("--target") || DEFAULT_TARGET;
  const dataDir = parseArg("--data-dir") || DEFAULT_DATA_DIR;
  const skipBuild = process.argv.includes("--skip-build");

  if (!fs.existsSync(targetDir)) {
    throw new Error(
      `No existe una instalación en "${targetDir}". Usa --target <ruta> o instala primero CoPlanner.`
    );
  }

  if (!skipBuild) {
    run(process.execPath, [path.join(ROOT, "scripts", "build-installer.mjs"), "--stage-only"], {
      cwd: ROOT,
    });
  }

  if (!fs.existsSync(STAGE_DIR)) {
    throw new Error(`No se encontró ${STAGE_DIR}.`);
  }

  const stopScript = path.join(targetDir, "runtime", "stop-coplanner.ps1");
  if (fs.existsSync(stopScript)) {
    run("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      stopScript,
      "-AppDir",
      targetDir,
    ]);
  }

  console.log(`[update:local] Actualizando archivos en ${targetDir}...`);
  fs.cpSync(STAGE_DIR, targetDir, { recursive: true, force: true });

  const migrateScript = path.join(targetDir, "scripts", "db-migrate.mjs");
  if (fs.existsSync(migrateScript)) {
    run(process.execPath, [migrateScript], {
      cwd: targetDir,
      env: { ...process.env, COPLANNER_DATA_DIR: dataDir },
    });
  }

  const trayVbs = path.join(targetDir, "runtime", "launch-tray.vbs");
  if (fs.existsSync(trayVbs)) {
    const wscript = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "wscript.exe");
    const child = spawnSync(wscript, [trayVbs, "-Background"], {
      cwd: targetDir,
      stdio: "ignore",
    });
    if (child.status !== 0) {
      console.warn("[update:local] No se pudo reiniciar la bandeja automáticamente; ábrela desde el menú Inicio.");
    }
  }

  console.log(`[update:local] LISTO: Instalación actualizada en ${targetDir}.`);
}

main();
