type BucketKey = string;

const buckets = new Map<BucketKey, number[]>();

const MAX_KEYS = 5000;

export function rateLimit(key: BucketKey, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (buckets.get(key) ?? []).filter(
    (t) => now - t < windowMs,
  );
  timestamps.push(now);
  buckets.set(key, timestamps);

  if (buckets.size > MAX_KEYS) {
    for (const [k, times] of buckets) {
      if (times.every((t) => now - t >= windowMs)) {
        buckets.delete(k);
      }
    }
  }
  return timestamps.length <= limit;
}
