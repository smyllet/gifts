import { BlockList, isIP } from 'node:net'

const reservedV4 = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  reservedV4.addSubnet(network, prefix, 'ipv4')

// Everything else is local, reserved, multicast, or holds an IPv4 address.
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')

// Within the former: protocols and tunnels (Teredo and 6to4 hold an IPv4 address), documentation.
const reservedV6 = new BlockList()
for (const [network, prefix] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  reservedV6.addSubnet(network, prefix, 'ipv6')

// Names kept for private networks, by a standard or by use. The Internet has none of them.
const localDomains =
  /(^|\.)(localhost|localdomain|local|internal|intranet|private|corp|home|lan|home\.arpa)$/

/** Whether this name can only be one of a private network, whatever a DNS says of it. */
export function isLocalName(hostname: string) {
  const name = hostname.toLowerCase().replace(/\.$/, '')
  return !name.includes('.') || localDomains.test(name)
}

/** Whether this IP address is one of the public Internet. */
export function isPublicAddress(address: string) {
  const family = isIP(address)
  if (family === 4) return !reservedV4.check(address, 'ipv4')
  return family === 6 && globalV6.check(address, 'ipv6') && !reservedV6.check(address, 'ipv6')
}
