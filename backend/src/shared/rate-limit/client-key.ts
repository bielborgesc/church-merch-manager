import { isIPv4, isIPv6 } from 'node:net';

const IPV4_MAPPED = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;
const IPV6_GROUPS = 8;
/** The first 4 groups (64 bits) identify the network; the rest is chosen by the device. */
const NETWORK_GROUPS = 4;

/**
 * The key a client is limited by. One IPv6 connection usually owns a whole /64 and
 * can change the rest at will, so IPv6 addresses are grouped by /64.
 */
export function clientKey(ip: string): string {
  const mapped = IPV4_MAPPED.exec(ip);
  if (mapped?.[1]) return mapped[1];
  if (isIPv4(ip) || !isIPv6(ip)) return ip;
  return `${expandIPv6(ip).slice(0, NETWORK_GROUPS).join(':')}::/64`;
}

/** "2001:db8::1" → ["2001","db8","0","0","0","0","0","1"]. */
function expandIPv6(ip: string): string[] {
  const [head = '', tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = ip.includes('::') && tail ? tail.split(':') : [];
  const missing = IPV6_GROUPS - left.length - right.length;
  const groups = ip.includes('::') ? [...left, ...Array<string>(missing).fill('0'), ...right] : left;
  return groups.map((group) => parseInt(group, 16).toString(16));
}
