import { describe, expect, it } from 'vitest';
import { assertSafePublicUrl, isPrivateOrReservedIp } from '../bots/shared/ssrf-guard.js';

describe('ssrf-guard', () => {
  it('blocks private and reserved IPs', () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.1')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
  });

  it('rejects localhost, non-http protocols, and embedded credentials', async () => {
    await expect(assertSafePublicUrl('http://localhost:3000/test')).rejects.toThrow();
    await expect(assertSafePublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(assertSafePublicUrl('file:///etc/passwd')).rejects.toThrow();
    await expect(assertSafePublicUrl('https://user:pass@example.com')).rejects.toThrow();
  });
});
