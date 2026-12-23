import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";

export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, "runs.db"));
  db.exec(
    "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, data TEXT NOT NULL)",
  );
  const put = db.prepare("INSERT OR REPLACE INTO runs VALUES (?,?)");
  const get = (id) =>
    JSON.parse(
      db.prepare("SELECT data FROM runs WHERE id=?").get(id)?.data || "null",
    );
  const list = (limit = -1) =>
    db
      .prepare("SELECT data FROM runs ORDER BY rowid DESC LIMIT ?")
      .all(limit)
      .map((r) => JSON.parse(r.data));
  function sync() {
    const lines = [
      "# Relay | workflow memory",
      "",
      "Generated from runs.db. Local edits will be replaced.",
      "",
    ];
    for (const r of list().filter(
      (r) => r.lesson && ["approved", "blocked", "rejected"].includes(r.state),
    )) {
      const failure = r.rows.find((t) => !t.pass);
      lines.push(
        "## " + r.key + " · " + r.state + " · " + r.id,
        r.score + "/100 · " + (r.digest || "verification failed"),
        r.repair || "",
        failure
          ? "Input " +
              failure.input +
              " expected " +
              failure.expected +
              " received " +
              failure.actual
          : "",
        r.lesson,
        "",
      );
    }
    writeFileSync(join(dir, ".memory.tmp"), lines.join("\n"));
    renameSync(join(dir, ".memory.tmp"), join(dir, "CLAUDE.md"));
  }
  function save(run) {
    put.run(run.id, JSON.stringify(run));
    if (["approved", "rejected", "blocked"].includes(run.state)) sync();
  }
  for (const r of list()) {
    if (r.state === "running") {
      r.state = "error";
      r.events.push({
        stage: 1,
        message: "Interrupted by restart",
        ms: Date.now() - r.started,
      });
      save(r);
    } else if (r.state === "recording") {
      r.state = r.decision;
      r.lesson = "Review persisted before restart. Check test evidence.";
      save(r);
    }
  }
  sync();
  return {
    save,
    get,
    list,
    close: () => db.close(),
    lessons: (key) =>
      list()
        .filter((r) => r.key === key && r.lesson)
        .slice(0, 2)
        .map((r) => r.lesson),
  };
}
