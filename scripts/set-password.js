import "dotenv/config";
import { stdin } from "node:process";
import { text } from "node:stream/consumers";

import pg from "pg";

import { hashPassword } from "../src/server/password.js";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || stdin.isTTY) {
    throw new Error("Usage: pnpm db:set-password <existing-email> with the password supplied through stdin.");
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required.");

  const password = (await text(stdin)).replace(/\r?\n$/, "");
  const passwordHash = await hashPassword(password);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const result = await client.query(
      'UPDATE "User" SET "password" = $1, "updatedAt" = NOW() WHERE "email" = $2',
      [passwordHash, email],
    );
    if (result.rowCount !== 1) throw new Error("No existing user matched that email.");
    console.log("Password updated for the existing user.");
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Password update failed.");
  process.exitCode = 1;
});
