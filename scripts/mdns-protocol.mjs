import os from "node:os";

export const DEFAULT_MDNS_HOST = "coplanner.local";
export const MDNS_MULTICAST_ADDR = "224.0.0.251";
export const MDNS_PORT = 5353;

const VIRTUAL_IFACE_RE =
  /(vethernet|wsl|docker|virtualbox|vmware|hyper-v|tailscale|zerotier|loopback|teredo|isatap)/i;

/**
 * Normaliza un nombre de host mDNS a minúsculas sin punto final.
 */
export function normalizeHostname(host) {
  const cleaned = String(host || DEFAULT_MDNS_HOST)
    .trim()
    .toLowerCase()
    .replace(/\.+$/, "");
  return cleaned || DEFAULT_MDNS_HOST;
}

/**
 * Codifica un nombre de dominio en etiquetas DNS (length-prefixed) terminadas en 0x00.
 */
export function encodeDnsName(hostname) {
  const normalized = normalizeHostname(hostname);
  const labels = normalized.split(".").filter(Boolean);
  const parts = [];
  for (const label of labels) {
    const labelBuf = Buffer.from(label, "ascii");
    if (labelBuf.length === 0 || labelBuf.length > 63) {
      throw new Error(`Etiqueta DNS inválida: "${label}"`);
    }
    parts.push(Buffer.from([labelBuf.length]), labelBuf);
  }
  parts.push(Buffer.from([0x00]));
  return Buffer.concat(parts);
}

/**
 * Decodifica un nombre DNS en `buf` a partir de `offset`, soportando compresión RFC 1035 (0xC0).
 * Devuelve `{ name, nextOffset }`.
 */
export function decodeDnsName(buf, offset) {
  const labels = [];
  let cursor = offset;
  let nextOffset = offset;
  let jumped = false;
  let safety = 0;

  while (cursor < buf.length && safety < 128) {
    safety += 1;
    const len = buf[cursor];
    if (len === 0) {
      if (!jumped) nextOffset = cursor + 1;
      return { name: labels.join(".").toLowerCase(), nextOffset };
    }
    if ((len & 0xc0) === 0xc0) {
      if (cursor + 1 >= buf.length) return null;
      const pointer = ((len & 0x3f) << 8) | buf[cursor + 1];
      if (!jumped) nextOffset = cursor + 2;
      cursor = pointer;
      jumped = true;
      continue;
    }
    if (cursor + 1 + len > buf.length) return null;
    labels.push(buf.subarray(cursor + 1, cursor + 1 + len).toString("ascii"));
    cursor += 1 + len;
    if (!jumped) nextOffset = cursor;
  }

  return null;
}

/**
 * Parsea una consulta mDNS/DNS y devuelve `{ id, isQuery, questions }`.
 */
export function parseMdnsQuery(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

  const id = buf.readUInt16BE(0);
  const flags = buf.readUInt16BE(2);
  const qdcount = buf.readUInt16BE(4);
  const isQuery = (flags & 0x8000) === 0;

  const questions = [];
  let offset = 12;

  for (let i = 0; i < qdcount; i += 1) {
    const decoded = decodeDnsName(buf, offset);
    if (!decoded || decoded.nextOffset + 4 > buf.length) break;
    const qtype = buf.readUInt16BE(decoded.nextOffset);
    const rawQclass = buf.readUInt16BE(decoded.nextOffset + 2);
    const unicastResponse = (rawQclass & 0x8000) !== 0;
    const qclass = rawQclass & 0x7fff;

    questions.push({
      name: normalizeHostname(decoded.name),
      qtype,
      qclass,
      unicastResponse,
    });
    offset = decoded.nextOffset + 4;
  }

  return { id, isQuery, questions };
}

/**
 * Construye una respuesta mDNS RFC 6762 de registro A para `hostname` -> `ipv4`.
 * Usar `ttl = 0` para anunciar despedida (goodbye packet).
 */
export function buildMdnsAResponse(hostname, ipv4, ttl = 120) {
  const octets = String(ipv4 || "")
    .trim()
    .split(".")
    .map((n) => Number(n));
  if (
    octets.length !== 4 ||
    octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
  ) {
    throw new Error(`Dirección IPv4 inválida: "${ipv4}"`);
  }

  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x0000, 0); // ID = 0 en mDNS
  header.writeUInt16BE(0x8400, 2); // QR = 1, AA = 1
  header.writeUInt16BE(0x0000, 4); // QDCOUNT = 0
  header.writeUInt16BE(0x0001, 6); // ANCOUNT = 1
  header.writeUInt16BE(0x0000, 8); // NSCOUNT = 0
  header.writeUInt16BE(0x0000, 10); // ARCOUNT = 0

  const nameBuf = encodeDnsName(hostname);

  const answerMeta = Buffer.alloc(10);
  answerMeta.writeUInt16BE(0x0001, 0); // TYPE = A
  answerMeta.writeUInt16BE(0x8001, 2); // CLASS = IN + cache-flush bit
  answerMeta.writeUInt32BE(Math.max(0, Math.floor(ttl)), 4); // TTL
  answerMeta.writeUInt16BE(4, 8); // RDLENGTH = 4 bytes IPv4

  const rdata = Buffer.from(octets);
  return Buffer.concat([header, nameBuf, answerMeta, rdata]);
}

/**
 * Construye una respuesta mDNS RFC 6762 §6.1 NSEC indicando que solo existe registro A
 * (evita timeouts de 2–4 s en Windows cuando consulta AAAA / IPv6).
 */
export function buildMdnsNsecAOnlyResponse(hostname, ttl = 120) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x0000, 0); // ID = 0
  header.writeUInt16BE(0x8400, 2); // QR = 1, AA = 1
  header.writeUInt16BE(0x0000, 4); // QDCOUNT = 0
  header.writeUInt16BE(0x0001, 6); // ANCOUNT = 1
  header.writeUInt16BE(0x0000, 8); // NSCOUNT = 0
  header.writeUInt16BE(0x0000, 10); // ARCOUNT = 0

  const nameBuf = encodeDnsName(hostname);
  // NSEC RDATA: next domain name + window 0, length 1, bitmap 0x40 (bit 1 = A)
  const rdata = Buffer.concat([nameBuf, Buffer.from([0x00, 0x01, 0x40])]);

  const answerMeta = Buffer.alloc(10);
  answerMeta.writeUInt16BE(0x002f, 0); // TYPE = NSEC (47)
  answerMeta.writeUInt16BE(0x8001, 2); // CLASS = IN + cache-flush bit
  answerMeta.writeUInt32BE(Math.max(0, Math.floor(ttl)), 4); // TTL
  answerMeta.writeUInt16BE(rdata.length, 8); // RDLENGTH

  return Buffer.concat([header, nameBuf, answerMeta, rdata]);
}

/**
 * Devuelve las direcciones IPv4 LAN externas ordenadas por prioridad
 * (interfaces físicas como Ethernet/Wi-Fi antes que adaptadores virtuales).
 */
export function getLanIPv4Addresses() {
  const nets = os.networkInterfaces();
  const list = [];

  for (const [iface, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const isVirtual = VIRTUAL_IFACE_RE.test(iface);
    const isWifiOrEth = /(wi-?fi|wlan|ethernet|eth)/i.test(iface);

    for (const addr of addrs) {
      if (addr.family !== "IPv4" && addr.family !== 4) continue;
      if (addr.internal) continue;
      if (addr.address.startsWith("169.254.")) continue;
      list.push({
        iface,
        address: addr.address,
        priority: isVirtual ? 2 : isWifiOrEth ? 0 : 1,
      });
    }
  }

  list.sort((a, b) => a.priority - b.priority);
  return list.map((item) => item.address);
}

/**
 * Devuelve la dirección IPv4 LAN principal o null si no hay red activa.
 */
export function getPrimaryLanIPv4() {
  return getLanIPv4Addresses()[0] || null;
}
