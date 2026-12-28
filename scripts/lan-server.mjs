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

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    const val = line.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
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
  const mainUrl = `http://${hostname}${portSuffix}`;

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
  if (lanIp) {
    console.log(`  IP LAN respaldo  : http://${lanIp}${portSuffix}`);
  }
  if (directPort80 && appPort !== 80 && compatProxyActive) {
    console.log(`  Alias compat.    : http://localhost:${appPort} -> :80`);
  } else if (!directPort80) {
    console.log(`  Puerto interno   : http://localhost:${appPort}`);
  }
  console.log(
    `  Anuncio mDNS     : ${mdnsActive ? `Activo (${hostname} -> ${lanIp || "sin IP"})` : "No disponible"}`
  );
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

  const nextBin = path.resolve(
    process.cwd(),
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

  const child = spawn(process.execPath, nextArgs, {
    stdio: "inherit",
    env: { ...process.env, PORT: String(nextPort) },
  });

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
  const shutdown = async (exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;

    if (proxyServer) {
      await new Promise((r) => proxyServer.close(() => r()));
    }
    await mdns.stop();
    if (!child.killed && child.exitCode === null) {
      child.kill("SIGTERM");
    }
    process.exit(exitCode);
  };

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
