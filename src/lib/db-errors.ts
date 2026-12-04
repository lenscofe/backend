interface PgError {
  code?: string;
  constraint_name?: string;
  constraint?: string;
  cause?: unknown;
}

/** Postgres unique-violation check that also looks through Drizzle's wrapped errors. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 4; depth++) {
    const e = current as PgError;
    if (e.code === "23505") {
      const name = e.constraint_name ?? e.constraint;
      return !constraint || name === constraint;
    }
    current = e.cause;
  }
  return false;
}
