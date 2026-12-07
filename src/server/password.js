import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const MAX_PASSWORD_BYTES = 128;
const saltBytes = 16;
const digestBytes = 32;
const hashFormat = /^scrypt\$v1\$([\w-]{22})\$([\w-]{43})$/;
const scryptOptions = {
  N: 32768,
  r: 8,
  p: 3,
  maxmem: 64 * 1024 * 1024,
};

/**
 * @param {string} password
 * @param {Buffer} salt
 * @returns {Promise<Buffer>}
 */
function deriveKey(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, digestBytes, scryptOptions, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/** @param {string} password */
export async function hashPassword(password) {
  const size = Buffer.byteLength(password, "utf8");
  if (size > MAX_PASSWORD_BYTES || [...password].length < 15) {
    throw new Error("Password must have at least 15 characters and at most 128 bytes.");
  }
  const salt = randomBytes(saltBytes);
  const digest = await deriveKey(password, salt);
  return ["scrypt", "v1", salt.toString("base64url"), digest.toString("base64url")].join("$");
}

/**
 * @param {string} password
 * @param {string | null | undefined} storedHash
 */
export async function verifyPassword(password, storedHash) {
  const [, saltValue, digestValue] = hashFormat.exec(storedHash ?? "") ?? [];
  const salt = saltValue ? Buffer.from(saltValue, "base64url") : Buffer.alloc(saltBytes);
  const expected = digestValue ? Buffer.from(digestValue, "base64url") : Buffer.alloc(digestBytes);
  const actual = await deriveKey(password, salt);
  const matches = timingSafeEqual(actual, expected);
  return Boolean(saltValue && digestValue && matches);
}
