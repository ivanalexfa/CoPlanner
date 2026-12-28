import dgram from "node:dgram";
import {
  DEFAULT_MDNS_HOST,
  MDNS_MULTICAST_ADDR,
  MDNS_PORT,
  buildMdnsAResponse,
  buildMdnsNsecAOnlyResponse,
  getLanIPv4Addresses,
  getPrimaryLanIPv4,
  normalizeHostname,
  parseMdnsQuery,
} from "./mdns-protocol.mjs";

const QUERY_TYPE_A = 1;
const QUERY_TYPE_AAAA = 28;
const QUERY_TYPE_ANY = 255;

/**
 * Inicia un respondedor mDNS (RFC 6762) para anunciar `hostname` en la red LAN.
 * Devuelve `{ active, hostname, getIPv4, stop }`.
 */
export function startMdnsResponder({
  hostname = DEFAULT_MDNS_HOST,
  logger = console,
} = {}) {
  const normalizedHost = normalizeHostname(hostname);
  const socket = dgram.createSocket({ type: "udp4", reuseAddr: true });
  const joinedIfaces = new Set();
  const timers = [];
  let active = false;
  let stopped = false;
  let currentIp = getPrimaryLanIPv4();

  const noopHandle = {
    active: false,
    hostname: normalizedHost,
    getIPv4: () => getPrimaryLanIPv4(),
    stop: async () => undefined,
  };

  const joinMulticastInterfaces = () => {
    const addrs = getLanIPv4Addresses();
    for (const ip of addrs) {
      if (joinedIfaces.has(ip)) continue;
      try {
        socket.addMembership(MDNS_MULTICAST_ADDR, ip);
        joinedIfaces.add(ip);
      } catch {
        // Algunas interfaces virtuales no admiten multicast; continuar con las demás
      }
    }
    if (joinedIfaces.size === 0) {
      try {
        socket.addMembership(MDNS_MULTICAST_ADDR);
      } catch {
        // Sin multicast disponible en este entorno
      }
    }
  };

  const sendAnnouncement = (ip, ttl = 120, targetAddr = MDNS_MULTICAST_ADDR, targetPort = MDNS_PORT) => {
    if (!active || stopped || !ip) return;
    try {
      const packet = buildMdnsAResponse(normalizedHost, ip, ttl);
      socket.send(packet, 0, packet.length, targetPort, targetAddr, () => undefined);
    } catch {
      // Ignorar errores transitorios de envío UDP
    }
  };

  const announce = (ttl = 120) => {
    const ip = getPrimaryLanIPv4();
    if (!ip) return;
    currentIp = ip;
    sendAnnouncement(ip, ttl);
  };

  socket.on("message", (msg, rinfo) => {
    if (stopped) return;
    const parsed = parseMdnsQuery(msg);
    if (!parsed || !parsed.isQuery) return;

    const aMatch = parsed.questions.find(
      (q) =>
        q.name === normalizedHost &&
        (q.qtype === QUERY_TYPE_A || q.qtype === QUERY_TYPE_ANY)
    );
    const aaaaMatch = parsed.questions.find(
      (q) => q.name === normalizedHost && q.qtype === QUERY_TYPE_AAAA
    );

    if (aaaaMatch && !aMatch) {
      try {
        const nsec = buildMdnsNsecAOnlyResponse(normalizedHost, 120);
        const destAddr = aaaaMatch.unicastResponse ? rinfo.address : MDNS_MULTICAST_ADDR;
        const destPort = aaaaMatch.unicastResponse ? rinfo.port : MDNS_PORT;
        socket.send(nsec, 0, nsec.length, destPort, destAddr, () => undefined);
      } catch {
        // Ignorar errores transitorios
      }
      return;
    }

    if (!aMatch) return;

    const ip = getPrimaryLanIPv4() || currentIp;
    if (!ip) return;
    currentIp = ip;

    if (aMatch.unicastResponse) {
      sendAnnouncement(ip, 120, rinfo.address, rinfo.port);
    } else {
      sendAnnouncement(ip, 120, MDNS_MULTICAST_ADDR, MDNS_PORT);
    }
  });

  return new Promise((resolve) => {
    const onStartupError = (err) => {
      logger.warn?.(
        `[mDNS] No se pudo iniciar el anuncio de ${normalizedHost} (UDP ${MDNS_PORT}): ${err?.code || err?.message}`
      );
      try {
        socket.close();
      } catch {
        // already closed
      }
      resolve(noopHandle);
    };

    socket.once("error", onStartupError);

    socket.bind(MDNS_PORT, () => {
      socket.removeListener("error", onStartupError);
      socket.on("error", () => {
        // Errores en tiempo de ejecución no deben tumbar el servidor
      });

      try {
        socket.setMulticastTTL(255);
        socket.setMulticastLoopback(true);
      } catch {
        // Ignorar si la plataforma restringe estas opciones
      }

      active = true;
      joinMulticastInterfaces();

      // Anuncios iniciales (RFC 6762) para poblar la caché LAN rápidamente
      announce(120);
      timers.push(setTimeout(() => announce(120), 1000));
      timers.push(setTimeout(() => announce(120), 3000));

      // Vigilar cambios de IP o nuevas interfaces cada 30 s
      const refreshInterval = setInterval(() => {
        if (stopped) return;
        joinMulticastInterfaces();
        const latestIp = getPrimaryLanIPv4();
        if (latestIp && latestIp !== currentIp) {
          currentIp = latestIp;
          announce(120);
        }
      }, 30000);
      refreshInterval.unref?.();
      timers.push(refreshInterval);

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
          if (!active) {
            done();
            return;
          }
          try {
            const ip = currentIp || getPrimaryLanIPv4();
            if (ip) {
              const goodbye = buildMdnsAResponse(normalizedHost, ip, 0);
              socket.send(
                goodbye,
                0,
                goodbye.length,
                MDNS_PORT,
                MDNS_MULTICAST_ADDR,
                () => {
                  try {
                    socket.close(() => done());
                  } catch {
                    done();
                  }
                }
              );
              return;
            }
          } catch {
            // cerrar abajo
          }
          try {
            socket.close(() => done());
          } catch {
            done();
          }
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
