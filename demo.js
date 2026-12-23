import { create, execute, decide } from "./engine.js";
import { writeFileSync, mkdirSync } from "node:fs";
import { exportReplay } from "./replay.js";
const runs = [];
mkdirSync("out", { recursive: true });
for (const [key, fault] of [
  ["latency", false],
  ["checkout", false],
  ["fleet", false],
  ["latency", true],
]) {
  const run = create(key, fault);
  const log = (r) => console.log(r.events.at(-1).message);
  await execute(run, log);
  if (run.state === "review" && key === "checkout") {
    await decide(run, run.digest, "rejected", log);
    run.events.find((e) => e.message.startsWith("Human decision")).message =
      "Demo script · rejected";
  }
  if (run.state === "error" || (fault && run.state !== "blocked"))
    process.exitCode = 1;
  runs.push(run);
}
exportReplay(runs, "out/Relay.html");
writeFileSync("out/runs.json", JSON.stringify(runs, null, 2));
