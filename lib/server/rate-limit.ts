/**
 * Fixed window per key, held in memory. Each server instance counts on its own,
 * which is enough to stop one caller from running up the model bill.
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
