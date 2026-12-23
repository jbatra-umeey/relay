import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { create, execute, decide } from "../engine.js";
import { openStore } from "../store.js";
import { canonical, compile } from "../verify.js";
const noop = () => {};
const fake = async (role, prompt, choices) => ({
  answer:
    {
      Planner: "convert",
      convert: "x * 1000",
      overrun: "x - 800",
      Verifier: "correct",
      Judge: "accept",
    }[role] || choices[0],
  tokens: 1,
});
const run = (fault = false, ask = fake) =>
  execute(create("latency", fault), noop, [], ask);
test("parallel calls overlap and generated module works independently", async () => {
  let active = 0,
    peak = 0;
  const r = await run(false, async (...args) => {
    peak = Math.max(++active, peak);
    await new Promise((done) => setTimeout(done, 10));
    active--;
    return fake(...args);
  });
  assert.equal(peak, 2);
  assert.equal(r.state, "review");
  assert.equal(r.score, 100);
  const { calculate } = await import(
    "data:text/javascript," + encodeURIComponent(r.source)
  );
  assert.equal(calculate(2), 1200);
  assert.throws(() => calculate(null));
});
test("optimistic models cannot override failing tests", async () => {
  const r = await run(true);
  assert.equal(r.state, "blocked");
  assert.equal(r.score, 20);
  assert.ok(!r.source);
  await assert.rejects(decide(r, r.digest, "approved", noop, fake));
});
test("bounded repair rechecks reversed order", async () => {
  const r = await run(false, (role, ...args) =>
    role === "Planner" ? { answer: "overrun", tokens: 1 } : fake(role, ...args),
  );
  assert.ok(r.repair);
  assert.equal(r.state, "review");
});
test("reject arbitrary program text and malformed plans", () => {
  for (const text of [
    "x + process.exit()",
    "x + 1;",
    "x ** 2",
    "x + 03",
    "x + 2\nalert(1)",
  ])
    assert.throws(() => canonical(text));
  assert.throws(() => compile(["a", "a"], { a: "x + 1" }));
  assert.throws(() => create("../etc"));
});
test("provider failure stops execution", async () => {
  const r = await run(false, () => {
    throw Error("secret");
  });
  assert.equal(r.state, "error");
  assert.ok(!JSON.stringify(r).includes("secret"));
});
test("review digest, replay protection and fallback memory", async () => {
  const r = await run();
  await assert.rejects(decide(r, "wrong", "approved", noop, fake));
  await decide(r, r.digest, "rejected", noop, () => {
    throw Error();
  });
  assert.equal(r.state, "rejected");
  assert.ok(r.lesson);
  await assert.rejects(decide(r, r.digest, "approved", noop, fake));
});
test("durable review, recovery and scoped memory", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "relay-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let db = openStore(dir);
  const r = await run(),
    interrupted = create("fleet");
  db.save(r);
  db.save(interrupted);
  db.close();
  db = openStore(dir);
  assert.equal(db.get(interrupted.id).state, "error");
  await decide(db.get(r.id), r.digest, "approved", db.save, fake);
  assert.equal(db.get(r.id).state, "approved");
  assert.equal(db.lessons("fleet").length, 0);
  assert.equal(db.lessons("latency").length, 1);
  assert.ok(readFileSync(join(dir, "CLAUDE.md"), "utf8").includes(r.digest));
  db.close();
});
test("empty or nonnumeric test oracles cannot complete by default", async () => {
  const { validate, catalog } = await import("../engine.js");
  for (const tests of [
    [],
    [
      [1, 1],
      [2, "two"],
    ],
  ])
    assert.throws(() => validate({ ...catalog.latency, tests }));
  assert.throws(() => create(["latency"]));
});
