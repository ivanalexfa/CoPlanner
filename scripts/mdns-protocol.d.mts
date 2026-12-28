export const DEFAULT_MDNS_HOST: string;
export const MDNS_MULTICAST_ADDR: string;
export const MDNS_MULTICAST_ADDR_V6: string;
export const MDNS_PORT: number;

export interface LanIPv6Interface {
  iface: string;
  address: string;
  scopeid: number;
  multicastIface: string;
}

export interface BuildMdnsAResponseOptions {
  includeNsecInAnswer?: boolean;
}

export interface MdnsQuestion {
  name: string;
  qtype: number;
  qclass: number;
  unicastResponse: boolean;
}

export interface ParsedMdnsQuery {
  id: number;
  isQuery: boolean;
  questions: MdnsQuestion[];
}

export function normalizeHostname(host?: string): string;
export function encodeDnsName(hostname: string): Buffer;
export function decodeDnsName(
  buf: Buffer,
  offset: number
): { name: string; nextOffset: number } | null;
export function parseMdnsQuery(buf: Buffer): ParsedMdnsQuery | null;
export function buildMdnsAResponse(
  hostname: string,
  ipv4: string,
  ttl?: number,
  options?: BuildMdnsAResponseOptions
): Buffer;
export function buildMdnsLegacyUnicastResponse(
  queryId: number,
  hostname: string,
  qtype: number,
  ipv4: string,
  ttl?: number
): Buffer;
export function buildMdnsNsecAOnlyResponse(
  hostname: string,
  ttl?: number
): Buffer;
export function getLanIPv4Addresses(): string[];
export function getLanIPv6Interfaces(): LanIPv6Interface[];
export function getPrimaryLanIPv4(): string | null;
