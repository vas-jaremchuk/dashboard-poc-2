import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { serverEnv } from "@/lib/env";
import * as schema from "./schema";

let db: ReturnType<typeof createDb> | undefined;

function createDb() {
  return drizzle(neon(serverEnv().DATABASE_URL), { schema });
}

/** The Neon database client. Created on first use, so builds work without DATABASE_URL. */
export function getDb() {
  db ??= createDb();
  return db;
}
