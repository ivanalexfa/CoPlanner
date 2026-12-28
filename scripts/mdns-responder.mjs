import dgram from "node:dgram";
import os from "node:os";
import {
  DEFAULT_MDNS_HOST,
  MDNS_MULTICAST_ADDR,
  MDNS_MULTICAST_ADDR_V6,
  MDNS_PORT,
  buildMdnsAResponse,
  buildMdnsLegacyUnicastResponse,
  buildMdnsNsecAOnlyResponse,
  getLanIPv4Addresses,
  getLanIPv6Interfaces,
  getPrimaryLanIPv4,
  normalizeHostname,
  parseMdnsQuery,
} from "./mdns-protocol.mjs";

const QUERY_TYPE_A = 1;
const QUERY_TYPE_AAAA = 28;
const QUERY_TYPE_ANY = 255;
const MDNS_DEFAULT_TTL = 1800;
const MDNS_ANNOUNCE_INTERVAL_MS = 60000;
const LEGACY_UNICAST_TTL = 10;

function stripZoneId(addr) {
  return String(addr || "")
    .split("%")[0]
    .trim()
    .toLowerCase();
}

function getLocalIpSet() {
  const set = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
  const nets = os.networkInterfaces();
  for (const addrs of Object.values(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      const normalized = stripZoneId(addr.address);
      if (normalized) set.add(normalized);
      if (addr.family === "IPv4" || addr.family === 4) {
        set.add(`::ffff:${normalized}`);
      }
    }
  }
  return set;
}

function sendUnicast(sock, packet, address, port) {
  if (!sock || !packet || !address || !port) return;
  try {
    sock.send(packet, 0, packet.length, port, address, () => undefined);
  } catch {
    // Ignorar errores transitorios de envío UDP
  }
}

/**
 * Inicia un respondedor mDNS dual-stack (IPv4 + IPv6 best-effort, RFC 6762)
 * para anunciar `hostname` en la red LAN.
 * Devuelve `{ active, hostname, getIPv4, stop }`.
 */
export function startMdnsResponder({
  hostname = DEFAULT_MDNS_HOST,
  logger = console,
} = {}) {
  const normalizedHost = normalizeHostname(hostname);
  const socket4 = dgram.createSocket({ type: "udp4", reuseAddr: true });
  let socket6 = null;

  const joinedV4 = new Set();
  const joinedV6 = new Set();
  const timers = [];

  let active = false;
  let activeV6 = false;
  let stopped = false;
  let currentIp = getPrimaryLanIPv4();

  const noopHandle = {
    active: false,
    hostname: normalizedHost,
    getIPv4: () => getPrimaryLanIPv4(),
    stop: async () => undefined,
  };

  const joinMulticastV4 = () => {
    const addrs = getLanIPv4Addresses();
    for (const ip of addrs) {
      if (joinedV4.has(ip)) continue;
      try {
        socket4.addMembership(MDNS_MULTICAST_ADDR, ip);
        joinedV4.add(ip);
      } catch {
        // Algunas interfaces virtuales no admiten multicast; continuar con las demás
      }
    }
    if (joinedV4.size === 0) {
      try {
        socket4.addMembership(MDNS_MULTICAST_ADDR);
      } catch {
        // Sin multicast disponible en este entorno
      }
    }
  };

  const joinMulticastV6 = () => {
    if (!socket6 || !activeV6) return;
    const ifaces = getLanIPv6Interfaces();
    for (const item of ifaces) {
      if (joinedV6.has(item.iface)) continue;
      try {
        socket6.addMembership(MDNS_MULTICAST_ADDR_V6, item.multicastIface);
        joinedV6.add(item.iface);
      } catch {
        // Continuar con otras interfaces IPv6
      }
    }
    if (joinedV6.size === 0) {
      try {
        socket6.addMembership(MDNS_MULTICAST_ADDR_V6);
      } catch {
        // Sin multicast IPv6 por defecto disponible
      }
    }
  };

  const sendMulticastV4 = (packet) => {
    if (!active || !packet) return;
    const addrs = getLanIPv4Addresses();
    let sent = false;
    for (const ifaceIp of addrs) {
      try {
        socket4.setMulticastInterface(ifaceIp);
      } catch {
        // Continuar usando interfaz actual si no permite cambiarla
      }
      try {
        socket4.send(
          packet,
          0,
          packet.length,
          MDNS_PORT,
          MDNS_MULTICAST_ADDR,
          () => undefined
        );
        sent = true;
      } catch {
        // Continuar con la siguiente interfaz
      }
    }
    if (!sent) {
      try {
        socket4.send(
          packet,
          0,
          packet.length,
          MDNS_PORT,
          MDNS_MULTICAST_ADDR,
          () => undefined
        );
      } catch {
        // Ignorar errores transitorios
      }
    }
  };

  const sendMulticastV6 = (packet) => {
    if (!socket6 || !activeV6 || !packet) return;
    const ifaces = getLanIPv6Interfaces();
    let sent = false;
    for (const item of ifaces) {
      try {
        socket6.setMulticastInterface(item.multicastIface);
      } catch {
        // Continuar usando interfaz actual si no permite cambiarla
      }
      try {
        socket6.send(
          packet,
          0,
          packet.length,
          MDNS_PORT,
          MDNS_MULTICAST_ADDR_V6,
          () => undefined
        );
        sent = true;
      } catch {
        // Continuar con la siguiente interfaz
      }
    }
    if (!sent) {
      try {
        socket6.send(
          packet,
          0,
          packet.length,
          MDNS_PORT,
          MDNS_MULTICAST_ADDR_V6,
          () => undefined
        );
      } catch {
        // Ignorar errores transitorios
      }
    }
  };

  const announce = (ttl = MDNS_DEFAULT_TTL) => {
    if (stopped || !active) return;
    const ip = getPrimaryLanIPv4() || currentIp;
    if (!ip) return;
    currentIp = ip;
    try {
      const packet = buildMdnsAResponse(normalizedHost, ip, ttl);
      sendMulticastV4(packet);
      if (activeV6) {
        sendMulticastV6(packet);
      }
    } catch {
      // Ignorar errores transitorios
    }
  };

  const handleMessage = (sock, isV6, msg, rinfo) => {
    if (stopped) return;
    const parsed = parseMdnsQuery(msg);
    if (!parsed || !parsed.isQuery) return;

    const matching = parsed.questions.filter((q) => q.name === normalizedHost);
    if (matching.length === 0) return;

    const ip = getPrimaryLanIPv4() || currentIp;
    if (!ip) return;
    currentIp = ip;

    // Consultas Legacy Unicast (RFC 6762 §6.7: puerto origen != 5353)
    if (rinfo.port !== MDNS_PORT) {
      for (const q of matching) {
        if (
          q.qtype === QUERY_TYPE_A ||
          q.qtype === QUERY_TYPE_AAAA ||
          q.qtype === QUERY_TYPE_ANY
        ) {
          try {
            const legacy = buildMdnsLegacyUnicastResponse(
              parsed.id,
              normalizedHost,
              q.qtype,
              ip,
              LEGACY_UNICAST_TTL
            );
            sendUnicast(sock, legacy, rinfo.address, rinfo.port);
          } catch {
            // Ignorar errores transitorios
          }
        }
      }
      return;
    }

    // Consultas mDNS estándar (puerto 5353)
    const aMatch = matching.find(
      (q) => q.qtype === QUERY_TYPE_A || q.qtype === QUERY_TYPE_ANY
    );
    const aaaaMatch = matching.find((q) => q.qtype === QUERY_TYPE_AAAA);

    let packet = null;
    try {
      if (aMatch && aaaaMatch) {
        packet = buildMdnsAResponse(normalizedHost, ip, MDNS_DEFAULT_TTL, {
          includeNsecInAnswer: true,
        });
      } else if (aMatch) {
        packet = buildMdnsAResponse(normalizedHost, ip, MDNS_DEFAULT_TTL);
      } else if (aaaaMatch) {
        packet = buildMdnsNsecAOnlyResponse(normalizedHost, MDNS_DEFAULT_TTL);
      } else {
        return;
      }
    } catch {
      return;
    }

    const wantUnicast = Boolean(
      (aMatch && aMatch.unicastResponse) || (aaaaMatch && aaaaMatch.unicastResponse)
    );

    if (wantUnicast) {
      sendUnicast(sock, packet, rinfo.address, rinfo.port);
      return;
    }

    // Respuesta multicast (QM)
    if (isV6) {
      sendMulticastV6(packet);
    } else {
      sendMulticastV4(packet);
    }

    // Copia unicast directa para evitar pérdidas o retrasos DTIM de multicast en Wi-Fi
    const remoteIp = stripZoneId(rinfo.address);
    const localIps = getLocalIpSet();
    if (remoteIp && !localIps.has(remoteIp)) {
      sendUnicast(sock, packet, rinfo.address, MDNS_PORT);
    }
  };

  socket4.on("message", (msg, rinfo) => handleMessage(socket4, false, msg, rinfo));

  const startSocket6 = () =>
    new Promise((resolveV6) => {
      let candidate;
      try {
        candidate = dgram.createSocket({
          type: "udp6",
          reuseAddr: true,
          ipv6Only: true,
        });
      } catch {
        resolveV6(false);
        return;
      }

      candidate.on("message", (msg, rinfo) =>
        handleMessage(candidate, true, msg, rinfo)
      );

      const onStartupError = () => {
        try {
          candidate.close();
        } catch {
          // already closed
        }
        resolveV6(false);
      };

      candidate.once("error", onStartupError);
      candidate.bind(MDNS_PORT, "::", () => {
        candidate.removeListener("error", onStartupError);
        candidate.on("error", () => {
          // Errores IPv6 en tiempo de ejecución no deben tumbar el servidor
        });
        try {
          candidate.setMulticastTTL(255);
          candidate.setMulticastLoopback(true);
        } catch {
          // Ignorar si la plataforma restringe estas opciones
        }
        socket6 = candidate;
        activeV6 = true;
        joinMulticastV6();
        resolveV6(true);
      });
    });

  return new Promise((resolve) => {
    const onStartupError = (err) => {
      logger.warn?.(
        `[mDNS] No se pudo iniciar el anuncio de ${normalizedHost} (UDP ${MDNS_PORT}): ${err?.code || err?.message}`
      );
      try {
        socket4.close();
      } catch {
        // already closed
      }
      resolve(noopHandle);
    };

    socket4.once("error", onStartupError);

    socket4.bind(MDNS_PORT, async () => {
      socket4.removeListener("error", onStartupError);
      socket4.on("error", () => {
        // Errores en tiempo de ejecución no deben tumbar el servidor
      });

      try {
        socket4.setMulticastTTL(255);
        socket4.setMulticastLoopback(true);
      } catch {
        // Ignorar si la plataforma restringe estas opciones
      }

      active = true;
      joinMulticastV4();

      // Socket IPv6 best-effort para evitar demoras AAAA en clientes dual-stack
      await startSocket6();

      // Anuncios iniciales (RFC 6762) para poblar la caché LAN rápidamente
      announce(MDNS_DEFAULT_TTL);
      timers.push(setTimeout(() => announce(MDNS_DEFAULT_TTL), 1000));
      timers.push(setTimeout(() => announce(MDNS_DEFAULT_TTL), 3000));

      // Re-anuncio periódico antes de expirar el TTL y vigilancia de cambios de IP
      const refreshInterval = setInterval(() => {
        if (stopped) return;
        joinMulticastV4();
        joinMulticastV6();
        const latestIp = getPrimaryLanIPv4();
        if (latestIp) {
          currentIp = latestIp;
          announce(MDNS_DEFAULT_TTL);
        }
      }, MDNS_ANNOUNCE_INTERVAL_MS);
      refreshInterval.unref?.();
      timers.push(refreshInterval);

      const closeSocketSafely = (sock) =>
        new Promise((done) => {
          if (!sock) {
            done();
            return;
          }
          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            done();
          };
          const safety = setTimeout(finish, 300);
          safety.unref?.();
          try {
            sock.close(() => {
              clearTimeout(safety);
              finish();
            });
          } catch {
            clearTimeout(safety);
            finish();
          }
        });

      const stop = () =>
        new Promise((done) => {
          if (stopped) {
            done();
            return;
          }
          stopped = true;
          for (const t of timers) {
            clearTimeout(t);
            clearInterval(t);
          }

          let finished = false;
          const finishAll = async () => {
            if (finished) return;
            finished = true;
            await Promise.all([
              closeSocketSafely(socket4),
              closeSocketSafely(socket6),
            ]);
            done();
          };

          const safety = setTimeout(() => {
            void finishAll();
          }, 500);
          safety.unref?.();

          if (active) {
            try {
              const ip = currentIp || getPrimaryLanIPv4();
              if (ip) {
                const goodbye = buildMdnsAResponse(normalizedHost, ip, 0);
                sendMulticastV4(goodbye);
                if (activeV6) {
                  sendMulticastV6(goodbye);
                }
              }
            } catch {
              // cerrar abajo
            }
          }

          // Breve margen para despachar paquetes goodbye antes de cerrar sockets
          const flushTimer = setTimeout(() => {
            clearTimeout(safety);
            void finishAll();
          }, 60);
          flushTimer.unref?.();
        });

      resolve({
        active: true,
        hostname: normalizedHost,
        getIPv4: () => getPrimaryLanIPv4() || currentIp,
        stop,
      });
    });
  });
}
