import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  DEFAULT_MDNS_HOST,
  getPrimaryLanIPv4,
  normalizeHostname,
} from "./mdns-protocol.mjs";
import { startMdnsResponder } from "./mdns-responder.mjs";

const APP_DIR = path.resolve(import.meta.dirname, "..");
const DATA_DIR = process.env.COPLANNER_DATA_DIR
  ? path.resolve(process.env.COPLANNER_DATA_DIR)
  : process.cwd();

function loadEnvLocal() {
  const candidates = Array.from(
    new Set([
      path.join(DATA_DIR, ".env.local"),
      path.join(process.cwd(), ".env.local"),
      path.join(APP_DIR, ".env.local"),
    ])
  );
  for (const envPath of candidates) {
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eqIdx = line.indexOf("=");
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = val;
      }
    }
    break;
  }
}

function resolveStorageDir() {
  const configured = process.env.STORAGE_DIR || "./storage";
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(DATA_DIR, configured);
}

function writeRuntimeStatus(payload) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      path.join(DATA_DIR, "runtime-status.json"),
      JSON.stringify(payload, null, 2),
      "utf8"
    );
  } catch (err) {
    console.warn("[AVISO] No se pudo escribir runtime-status.json:", err?.message || err);
  }
}

function clearRuntimeStatus() {
  try {
    const statusPath = path.join(DATA_DIR, "runtime-status.json");
    if (fs.existsSync(statusPath)) fs.unlinkSync(statusPath);
  } catch {
    // ignorar error de limpieza
  }
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(false));
    tester.listen(port, "0.0.0.0", () => {
      tester.close(() => resolve(true));
    });
  });
}

function startTcpProxy(listenPort, targetPort) {
  return new Promise((resolve) => {
    const server = net.createServer((clientSocket) => {
      const upstream = net.connect(targetPort, "127.0.0.1");
      clientSocket.setNoDelay(true);
      upstream.setNoDelay(true);
      clientSocket.setKeepAlive(true, 15000);
      upstream.setKeepAlive(true, 15000);

      const closeBoth = () => {
        if (!clientSocket.destroyed) clientSocket.destroy();
        if (!upstream.destroyed) upstream.destroy();
      };

      clientSocket.on("error", closeBoth);
      upstream.on("error", closeBoth);
      clientSocket.on("close", () => {
        if (!upstream.destroyed) upstream.destroy();
      });
      upstream.on("close", () => {
        if (!clientSocket.destroyed) clientSocket.destroy();
      });

      clientSocket.pipe(upstream);
      upstream.pipe(clientSocket);
    });

    server.once("error", (err) => {
      resolve({ ok: false, error: err, server: null });
    });

    server.listen(listenPort, "0.0.0.0", () => {
      resolve({ ok: true, error: null, server });
    });
  });
}

function printBanner({
  hostname,
  publicPort,
  appPort,
  lanIp,
  directPort80,
  compatProxyActive,
  mdnsActive,
}) {
  const portSuffix = publicPort === 80 ? "" : `:${publicPort}`;
  const lanUrl = lanIp ? `http://${lanIp}${portSuffix}` : null;
  const localUrl =
    publicPort === 80 ? "http://localhost" : `http://localhost:${publicPort}`;
  const mainUrl = lanUrl || localUrl;

  console.log("");
  console.log("====================================================");
  console.log("  CoPlanner — Servidor Local / LAN activo");
  console.log("====================================================");
  console.log(
    `  Enlace principal : ${mainUrl}${directPort80 ? " (directo en Next.js, sin proxy)" : ""}`
  );
  if (publicPort === 80) {
    console.log(`  En este equipo   : http://localhost`);
  }
  if (directPort80 && appPort !== 80 && compatProxyActive) {
    console.log(`  Alias compat.    : http://localhost:${appPort} -> :80`);
  } else if (!directPort80) {
    console.log(`  Puerto interno   : http://localhost:${appPort}`);
  }
  if (mdnsActive) {
    console.log(
      `  Alias mDNS       : http://${hostname}${portSuffix} (opcional -> ${lanIp || "sin IP"})`
    );
  } else {
    console.log("  Alias mDNS       : No disponible");
  }
  console.log("====================================================");
  console.log("  Presiona Ctrl+C para detener el servidor.");
  console.log("");
}

async function main() {
  loadEnvLocal();

  const isDev = process.argv.includes("--dev");
  const appPort = Number(process.env.PORT || 3000);
  const requestedPublicPort = Number(process.env.PUBLIC_PORT || 80);
  const mdnsHost = normalizeHostname(process.env.MDNS_HOST || DEFAULT_MDNS_HOST);

  // 1. Preferir ejecutar Next.js directamente en el puerto 80 (sin proxy TCP intermedio)
  let directPort80 = false;
  let nextPort = appPort;
  let activePublicPort = appPort;

  if (requestedPublicPort === 80) {
    if (appPort === 80) {
      directPort80 = true;
      nextPort = 80;
      activePublicPort = 80;
    } else {
      const port80Free = await isPortAvailable(80);
      if (port80Free) {
        directPort80 = true;
        nextPort = 80;
        activePublicPort = 80;
      } else {
        console.warn(
          `[AVISO] No se pudo usar el puerto 80 (ocupado o sin permisos). Usando puerto ${appPort}.`
        );
      }
    }
  }

  const storageDir = resolveStorageDir();
  fs.mkdirSync(storageDir, { recursive: true });

  const standaloneServer = path.join(APP_DIR, "server.js");
  const useStandalone = !isDev && fs.existsSync(standaloneServer);

  const childEnv = {
    ...process.env,
    PORT: String(nextPort),
    HOSTNAME: "0.0.0.0",
    STORAGE_DIR: storageDir,
    COPLANNER_DATA_DIR: DATA_DIR,
  };

  let child;
  if (useStandalone) {
    child = spawn(process.execPath, [standaloneServer], {
      cwd: APP_DIR,
      stdio: "inherit",
      env: childEnv,
    });
  } else {
    const nextBin = path.resolve(
      APP_DIR,
      "node_modules",
      "next",
      "dist",
      "bin",
      "next"
    );
    const nextArgs = isDev
      ? [nextBin, "dev", "--turbopack", "-H", "0.0.0.0", "-p", String(nextPort)]
      : [
          nextBin,
          "start",
          "-H",
          "0.0.0.0",
          "-p",
          String(nextPort),
          "--keepAliveTimeout",
          "65000",
        ];

    child = spawn(process.execPath, nextArgs, {
      cwd: APP_DIR,
      stdio: "inherit",
      env: childEnv,
    });
  }

  // 2. Proxy inverso opcional appPort -> 80 para compatibilidad (localhost:3000 y chequeo en .bat)
  let proxyServer = null;
  if (directPort80 && appPort !== 80) {
    const proxyRes = await startTcpProxy(appPort, 80);
    if (proxyRes.ok) {
      proxyServer = proxyRes.server;
    } else {
      console.warn(
        `[AVISO] No se pudo abrir el alias de compatibilidad en el puerto ${appPort} (${proxyRes.error?.code || proxyRes.error?.message}). El servidor principal sigue activo en el puerto 80.`
      );
    }
  }

  // 3. Iniciar anuncio mDNS en LAN
  const mdns = await startMdnsResponder({ hostname: mdnsHost });

  const lanIp = getPrimaryLanIPv4();
  const portSuffix = activePublicPort === 80 ? "" : `:${activePublicPort}`;
  const lanUrl = lanIp ? `http://${lanIp}${portSuffix}` : null;
  const localUrl =
    activePublicPort === 80
      ? "http://localhost"
      : `http://localhost:${activePublicPort}`;
  const mdnsUrl = `http://${mdnsHost}${portSuffix}`;
  const mainUrl = lanUrl || localUrl;
  writeRuntimeStatus({
    pid: process.pid,
    childPid: child.pid ?? null,
    mainUrl,
    lanUrl,
    localUrl,
    mdnsUrl,
    publicPort: activePublicPort,
    appPort,
    healthPort: nextPort,
    mdnsHost,
    mdnsActive: mdns.active,
    mode: useStandalone ? "standalone" : isDev ? "dev" : "start",
    dataDir: DATA_DIR,
    startedAt: new Date().toISOString(),
  });

  printBanner({
    hostname: mdnsHost,
    publicPort: activePublicPort,
    appPort,
    lanIp,
    directPort80,
    compatProxyActive: Boolean(proxyServer),
    mdnsActive: mdns.active,
  });

  let shuttingDown = false;
  const stopSignalPath = path.join(DATA_DIR, "stop.signal");
  let stopTimer = null;

  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    if (stopTimer) clearInterval(stopTimer);
    clearRuntimeStatus();
    if (proxyServer) {
      await new Promise((r) => proxyServer.close(() => r()));
    }
    await mdns.stop();
    if (!child.killed && child.exitCode === null) {
      child.kill("SIGTERM");
    }
    process.exit(exitCode);
  };

  stopTimer = setInterval(() => {
    if (fs.existsSync(stopSignalPath)) {
      try {
        fs.unlinkSync(stopSignalPath);
      } catch {
        // ignorar
      }
      shutdown(0);
    }
  }, 1000);
  if (typeof stopTimer.unref === "function") stopTimer.unref();

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));

  child.on("exit", async (code) => {
    if (!shuttingDown) {
      await shutdown(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error("[ERROR]", err?.message || err);
  process.exit(1);
});
