/**
 * Manage staff logins for the admin dashboard. Public sign-up is disabled,
 * so this is the only way to create or reset accounts.
 *
 *   npm run staff -- list
 *   npm run staff -- add <email> "<Full Name>" [owner|staff]
 *   npm run staff -- reset-password <email>
 *   npm run staff -- remove <email>
 *
 * `add` and `reset-password` print a new random password once. Share it privately
 * with the staff member. Removing a user also ends all their sessions.
 */
import "../src/config/load-dotenv";
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/db/schema";

const client = postgres(process.env.DATABASE_URL!, {
  max: 1,
  ssl: process.env.DATABASE_SSL === "require" ? "require" : undefined,
});
const db = drizzle(client, { schema, casing: "snake_case" });

/** 16 characters from an unambiguous alphabet (no 0/O, 1/l/I). */
function generatePassword() {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(16), (b) => alphabet[b % alphabet.length]).join("");
}

function usage(): never {
  console.log(`Usage:
  npm run staff -- list
  npm run staff -- add <email> "<Full Name>" [owner|staff]
  npm run staff -- reset-password <email>
  npm run staff -- remove <email>`);
  process.exit(1);
}

async function findUser(email: string) {
  return db.query.user.findFirst({ where: eq(schema.user.email, email.toLowerCase()) });
}

async function list() {
  const users = await db.query.user.findMany({ orderBy: (u, { asc }) => asc(u.createdAt) });
  if (!users.length) return console.log("No staff accounts.");
  for (const u of users) console.log(`${u.role.padEnd(6)}  ${u.email.padEnd(32)}  ${u.name}`);
}

async function add(email: string | undefined, name: string | undefined, role = "staff") {
  if (!email || !name || !/^\S+@\S+\.\S+$/.test(email)) usage();
  if (role !== "owner" && role !== "staff") usage();
  if (await findUser(email)) throw new Error(`${email} already exists`);
  const password = generatePassword();
  const userId = randomUUID();
  await db.transaction(async (tx) => {
    await tx
      .insert(schema.user)
      .values({ id: userId, name, email: email.toLowerCase(), emailVerified: true, role });
    await tx.insert(schema.account).values({
      id: randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword(password),
    });
  });
  console.log(`✓ ${role} account created\n  email:    ${email.toLowerCase()}\n  password: ${password}`);
}

async function resetPassword(email: string | undefined) {
  if (!email) usage();
  const found = await findUser(email);
  if (!found) throw new Error(`${email} not found`);
  const password = generatePassword();
  await db.transaction(async (tx) => {
    await tx
      .update(schema.account)
      .set({ password: await hashPassword(password), updatedAt: new Date() })
      .where(and(eq(schema.account.userId, found.id), eq(schema.account.providerId, "credential")));
    // Sign the user out everywhere so the old password stops working immediately.
    await tx.delete(schema.session).where(eq(schema.session.userId, found.id));
  });
  console.log(`✓ password reset for ${found.email}\n  password: ${password}`);
}

async function remove(email: string | undefined) {
  if (!email) usage();
  const found = await findUser(email);
  if (!found) throw new Error(`${email} not found`);
  if (found.role === "owner") {
    const owners = await db.query.user.findMany({ where: eq(schema.user.role, "owner") });
    if (owners.length <= 1) throw new Error("Refusing to remove the last owner account");
  }
  await db.delete(schema.user).where(eq(schema.user.id, found.id));
  console.log(`✓ removed ${found.email}`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case "list":
      return list();
    case "add":
      return add(args[0], args[1], args[2]);
    case "reset-password":
      return resetPassword(args[0]);
    case "remove":
      return remove(args[0]);
    default:
      usage();
  }
}

main()
  .catch((err) => {
    console.error(`✗ ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => client.end());
