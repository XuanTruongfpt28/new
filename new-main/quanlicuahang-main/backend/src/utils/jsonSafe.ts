/**
 * Recursively converts PostgreSQL BigInt (int8) values returned by Prisma $queryRaw
 * into JSON-serializable numbers/strings while preserving Date instances.
 */
export const toJsonSafe = <T>(value: T): T => {
  if (typeof value === 'bigint') {
    const asNumber = Number(value);
    return (Number.isSafeInteger(asNumber) ? asNumber : value.toString()) as unknown as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => toJsonSafe(item)) as unknown as T;
  }

  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = toJsonSafe(v);
    }
    return out as T;
  }

  return value;
};
