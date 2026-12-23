import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportReplay } from "../replay.js";
test("replays encode script delimiters and embed evidence", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "replay-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "result.html");
  exportReplay([{ state: "blocked", lesson: "</script><script>bad" }], path);
  const html = readFileSync(path, "utf8");
  assert.ok(!html.includes("</script><script>bad"));
  assert.ok(html.includes('"state":"blocked"'));
  assert.ok(!html.includes("/*TRACE*/"));
});
