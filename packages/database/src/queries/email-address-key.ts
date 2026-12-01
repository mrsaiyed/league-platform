// An address's key in email_deliveries and email_status.blocked_addresses (0049, T-864):
// the address trimmed, A to Z lower-cased, SHA-256 in hex. The tables never hold the
// address itself.
import { createHash } from 'node:crypto';

export function emailAddressKey(address: string): string {
  const plain = address
    .trim()
    .replace(/[A-Z]/g, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
  return createHash('sha256').update(plain).digest('hex');
}
