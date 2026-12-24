/**
 * Fixed window per key, held in memory. It only slows one caller down: each server
 * instance counts on its own. The daily totals in the store are the real limit.
 */
export function createLimiter(options: { limit: number; windowMs: number; maxKeys?: number }) {
  const { limit, windowMs, maxKeys = 5000 } = options;
  const windows = new Map<string, { start: number; count: number }>();

  return function allow(key: string, now = Date.now()): boolean {
    const current = windows.get(key);
    if (current && now - current.start < windowMs) {
      current.count += 1;
      return current.count <= limit;
    }
    windows.delete(key);
    if (windows.size >= maxKeys) {
      // Insertion order is start order, so the first entry is the oldest.
      const oldest = windows.keys().next().value;
      if (oldest !== undefined) windows.delete(oldest);
    }
    windows.set(key, { start: now, count: 1 });
    return limit > 0;
  };
}

/** Set by the hosting proxy. Without a proxy a caller can forge it. */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for');
  return forwarded?.split(',')[0]?.trim() || 'unknown';
}

/** One home or office. With IPv6 it owns the whole first half of the address, so the rest says nothing. */
export function network(address: string): string {
  if (!address.includes(':')) return address;
  if (address.includes('.')) return address.slice(address.lastIndexOf(':') + 1);
  const [head = '', tail] = address.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - start.length - end.length);
  return [...start, ...Array<string>(zeros).fill('0'), ...end]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':');
}
