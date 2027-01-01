import { execFileSync } from "node:child_process";
import { release } from "../plugin-fixture.mjs";
import assert from "node:assert/strict";

function command(args, input) {
  assert.ok(
    process.env.AUTOSAVE_TEST_DB?.startsWith("presentation-save-test-"),
  );
  return JSON.parse(
    execFileSync(process.execPath, ["build/plugin.mjs", ...args], {
      input,
      encoding: "utf8",
    }),
  );
}
export function current() {
  return command(["status"]).active;
}
export function publish(sequence) {
  const packet = release(sequence, [
    "edit_block",
    "write_dsl",
    "insert_slide",
    "delete_slide",
    "move_slide",
    "set_theme",
  ]);
  const status = command(["receive"], JSON.stringify(packet));
  if (sequence === 1) return command(["approve", status.pending.id]).active;
  assert.equal(status.pending, null);
  assert.equal(status.active.sequence, sequence);
  return status.active;
}
