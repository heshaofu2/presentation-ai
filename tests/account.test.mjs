import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";

const { normalizePhone, maskedPhone, returnPath } = await createJiti(import.meta.url).import(
  "../src/lib/account.ts",
);

test("Chinese mobile numbers have one identity and only a masked form is returned for display", () => {
  for (const input of ["13900000001", " +8613900000001 "]) {
    assert.equal(normalizePhone(input), "+8613900000001");
    assert.equal(maskedPhone(normalizePhone(input)), "+86139****0001");
  }
  for (const input of [
    null,
    13900000001,
    "",
    "+12025550123",
    "1390000000",
    "+8612900000001",
    "139000000011",
  ]) {
    assert.equal(normalizePhone(input), null);
  }
  assert.equal(maskedPhone(null), null);
});

test("auth returns to the original local path, never to another origin or auth endpoint", () => {
  const route = "/presentation/original?view=normal#card";
  assert.equal(returnPath(route), route);
  for (const input of [
    null,
    "//external.test",
    "https://external.test/xx",
    "/\\external.test",
    "/auth/signin",
    "/api/auth/session",
    "javascript:void(0)",
    "/..//external.test",
  ]) {
    assert.equal(returnPath(input), "/presentation");
  }
});
