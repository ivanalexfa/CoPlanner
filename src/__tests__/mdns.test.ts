import { describe, expect, it } from "vitest";
import {
  buildMdnsAResponse,
  buildMdnsLegacyUnicastResponse,
  buildMdnsNsecAOnlyResponse,
  decodeDnsName,
  encodeDnsName,
  normalizeHostname,
  parseMdnsQuery,
} from "../../scripts/mdns-protocol.mjs";

function buildTestQuery(
  hostname: string,
  { qtype = 1, unicastResponse = false }: { qtype?: number; unicastResponse?: boolean } = {}
) {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0x0000, 0); // ID
  header.writeUInt16BE(0x0000, 2); // Standard query
  header.writeUInt16BE(0x0001, 4); // QDCOUNT = 1

  const nameBuf = encodeDnsName(hostname);
  const meta = Buffer.alloc(4);
  meta.writeUInt16BE(qtype, 0);
  meta.writeUInt16BE(unicastResponse ? 0x8001 : 0x0001, 2);
  return Buffer.concat([header, nameBuf, meta]);
}

describe("Protocolo mDNS para coplanner.local", () => {
  it("normaliza el hostname a minúsculas sin punto final", () => {
    expect(normalizeHostname("CoPlanner.LOCAL.")).toBe("coplanner.local");
    expect(normalizeHostname("")).toBe("coplanner.local");
  });

  it("parsea consultas mDNS estándar y el bit unicast (QU)", () => {
    const qMulticast = parseMdnsQuery(buildTestQuery("CoPlanner.local"));
    expect(qMulticast?.isQuery).toBe(true);
    expect(qMulticast?.questions).toEqual([
      {
        name: "coplanner.local",
        qtype: 1,
        qclass: 1,
        unicastResponse: false,
      },
    ]);

    const qUnicast = parseMdnsQuery(
      buildTestQuery("coplanner.local", { qtype: 255, unicastResponse: true })
    );
    expect(qUnicast?.questions[0]).toEqual({
      name: "coplanner.local",
      qtype: 255,
      qclass: 1,
      unicastResponse: true,
    });
  });

  it("construye respuestas RFC 6762 válidas con IPv4, NSEC adicional y soporte goodbye (TTL=0)", () => {
    const pkt = buildMdnsAResponse("coplanner.local", "192.168.1.31", 300);
    expect(pkt.readUInt16BE(0)).toBe(0x0000); // ID
    expect(pkt.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1
    expect(pkt.readUInt16BE(6)).toBe(0x0001); // ANCOUNT=1
    expect(pkt.readUInt16BE(10)).toBe(0x0001); // ARCOUNT=1 (NSEC A-only)

    const decoded = decodeDnsName(pkt, 12);
    expect(decoded?.name).toBe("coplanner.local");
    const pos = decoded!.nextOffset;
    expect(pkt.readUInt16BE(pos)).toBe(1); // TYPE A
    expect(pkt.readUInt16BE(pos + 2)).toBe(0x8001); // IN + cache-flush
    expect(pkt.readUInt32BE(pos + 4)).toBe(300); // TTL
    expect(pkt.readUInt16BE(pos + 8)).toBe(4); // RDLENGTH
    expect([...pkt.subarray(pos + 10, pos + 14)]).toEqual([192, 168, 1, 31]);

    // Verificar registro NSEC adicional
    const addOwner = decodeDnsName(pkt, pos + 14);
    expect(addOwner?.name).toBe("coplanner.local");
    const nsecPos = addOwner!.nextOffset;
    expect(pkt.readUInt16BE(nsecPos)).toBe(47); // TYPE = NSEC
    expect(pkt.readUInt16BE(nsecPos + 2)).toBe(0x8001); // IN + cache-flush
    expect(pkt.readUInt32BE(nsecPos + 4)).toBe(300);

    // Goodbye (TTL=0) no incluye NSEC adicional
    const goodbye = buildMdnsAResponse("coplanner.local", "192.168.1.31", 0);
    expect(goodbye.readUInt16BE(10)).toBe(0x0000); // ARCOUNT=0
    expect(goodbye.readUInt32BE(pos + 4)).toBe(0);
  });

  it("soporta punteros de compresión DNS al decodificar nombres", () => {
    const base = Buffer.concat([
      Buffer.alloc(12),
      encodeDnsName("coplanner.local"),
      Buffer.from([0xc0, 0x0c]), // puntero al offset 12
    ]);
    const nameOffset = 12 + encodeDnsName("coplanner.local").length;
    const decoded = decodeDnsName(base, nameOffset);
    expect(decoded).toEqual({
      name: "coplanner.local",
      nextOffset: nameOffset + 2,
    });
  });

  it("construye respuesta NSEC A-only para evitar timeout IPv6 (AAAA)", () => {
    const pkt = buildMdnsNsecAOnlyResponse("coplanner.local", 120);
    expect(pkt.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1
    expect(pkt.readUInt16BE(6)).toBe(0x0001); // ANCOUNT=1

    const owner = decodeDnsName(pkt, 12);
    expect(owner?.name).toBe("coplanner.local");
    const pos = owner!.nextOffset;
    expect(pkt.readUInt16BE(pos)).toBe(47); // TYPE = NSEC
    expect(pkt.readUInt16BE(pos + 2)).toBe(0x8001); // IN + cache-flush
    expect(pkt.readUInt32BE(pos + 4)).toBe(120);

    const rdlen = pkt.readUInt16BE(pos + 8);
    const rdataStart = pos + 10;
    const nextDomain = decodeDnsName(pkt, rdataStart);
    expect(nextDomain?.name).toBe("coplanner.local");
    expect([...pkt.subarray(nextDomain!.nextOffset, rdataStart + rdlen)]).toEqual([
      0x00, 0x01, 0x40,
    ]);
  });

  it("permite incluir NSEC A-only directamente en la sección Answer para consultas [A, AAAA]", () => {
    const pkt = buildMdnsAResponse("coplanner.local", "192.168.1.31", 1800, {
      includeNsecInAnswer: true,
    });
    expect(pkt.readUInt16BE(0)).toBe(0x0000); // ID
    expect(pkt.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1
    expect(pkt.readUInt16BE(6)).toBe(0x0002); // ANCOUNT=2 (A + NSEC)
    expect(pkt.readUInt16BE(10)).toBe(0x0000); // ARCOUNT=0

    const firstOwner = decodeDnsName(pkt, 12);
    expect(firstOwner?.name).toBe("coplanner.local");
    const aPos = firstOwner!.nextOffset;
    expect(pkt.readUInt16BE(aPos)).toBe(1); // TYPE = A
    expect(pkt.readUInt16BE(aPos + 2)).toBe(0x8001); // IN + cache-flush
    expect(pkt.readUInt32BE(aPos + 4)).toBe(1800);
    expect([...pkt.subarray(aPos + 10, aPos + 14)]).toEqual([192, 168, 1, 31]);

    const secondOwner = decodeDnsName(pkt, aPos + 14);
    expect(secondOwner?.name).toBe("coplanner.local");
    const nsecPos = secondOwner!.nextOffset;
    expect(pkt.readUInt16BE(nsecPos)).toBe(47); // TYPE = NSEC
    expect(pkt.readUInt16BE(nsecPos + 2)).toBe(0x8001); // IN + cache-flush
    expect(pkt.readUInt32BE(nsecPos + 4)).toBe(1800);
  });

  it("construye respuestas Legacy Unicast (RFC 6762 §6.7) para A y NODATA para AAAA", () => {
    const aPkt = buildMdnsLegacyUnicastResponse(
      0x4a2f,
      "coplanner.local",
      1,
      "192.168.1.31",
      30
    );
    expect(aPkt.readUInt16BE(0)).toBe(0x4a2f); // ID preservado
    expect(aPkt.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1, RCODE=0
    expect(aPkt.readUInt16BE(4)).toBe(0x0001); // QDCOUNT=1
    expect(aPkt.readUInt16BE(6)).toBe(0x0001); // ANCOUNT=1
    expect(aPkt.readUInt16BE(10)).toBe(0x0000); // ARCOUNT=0

    const qName = decodeDnsName(aPkt, 12);
    expect(qName?.name).toBe("coplanner.local");
    expect(aPkt.readUInt16BE(qName!.nextOffset)).toBe(1); // QTYPE = A
    expect(aPkt.readUInt16BE(qName!.nextOffset + 2)).toBe(0x0001); // QCLASS = IN

    const ansName = decodeDnsName(aPkt, qName!.nextOffset + 4);
    expect(ansName?.name).toBe("coplanner.local");
    const ansPos = ansName!.nextOffset;
    expect(aPkt.readUInt16BE(ansPos)).toBe(1); // TYPE = A
    expect(aPkt.readUInt16BE(ansPos + 2)).toBe(0x0001); // SIN cache-flush
    expect(aPkt.readUInt32BE(ansPos + 4)).toBe(10); // TTL cap <= 10
    expect(aPkt.readUInt16BE(ansPos + 8)).toBe(4); // RDLENGTH
    expect([...aPkt.subarray(ansPos + 10, ansPos + 14)]).toEqual([192, 168, 1, 31]);

    const aaaaPkt = buildMdnsLegacyUnicastResponse(
      0x1234,
      "coplanner.local",
      28,
      "192.168.1.31",
      10
    );
    expect(aaaaPkt.readUInt16BE(0)).toBe(0x1234); // ID preservado
    expect(aaaaPkt.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1, RCODE=0
    expect(aaaaPkt.readUInt16BE(4)).toBe(0x0001); // QDCOUNT=1
    expect(aaaaPkt.readUInt16BE(6)).toBe(0x0000); // ANCOUNT=0 (NODATA)
    const aaaaQ = decodeDnsName(aaaaPkt, 12);
    expect(aaaaQ?.name).toBe("coplanner.local");
    expect(aaaaPkt.readUInt16BE(aaaaQ!.nextOffset)).toBe(28); // QTYPE = AAAA
    expect(aaaaPkt.readUInt16BE(aaaaQ!.nextOffset + 2)).toBe(0x0001); // QCLASS = IN
  });
});
