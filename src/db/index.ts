import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dbSsl } from "../config/db-ssl";
import { env } from "../env";
import * as schema from "./schema";

/** One connection pool per process. */
export const sql = postgres(env.DATABASE_URL, {
  max: env.DATABASE_POOL_MAX,
  prepare: env.DATABASE_PREPARED_STATEMENTS,
  ssl: dbSsl(env.DATABASE_SSL),
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle(sql, { schema, casing: "snake_case" });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
