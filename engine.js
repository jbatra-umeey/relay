import { Worker } from "node:worker_threads";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { infer, model } from "./provider.js";
import { canonical } from "./verify.js";

export const catalog = JSON.parse(
  readFileSync(new URL("./examples/catalog.json", import.meta.url)),
);
export function validate(spec) {
  const tasks = Object.entries(spec.steps);
  if (
    ![spec.title, spec.brief].every(
      (v) => typeof v === "string" && v.length > 0 && v.length <= 600,
    ) ||
    tasks.length !== 2 ||
    tasks.some(
      ([name, options]) =>
        !/^[a-z]{1,30}$/.test(name) ||
        !Array.isArray(options) ||
        options.length < 2 ||
        typeof options[0] !== "string" ||
        options.slice(1).some((v) => canonical(v) !== v),
    ) ||
    !Array.isArray(spec.tests) ||
    spec.tests.length < 2 ||
    spec.tests.length > 100 ||
    spec.tests.some(
      (pair) =>
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every(Number.isFinite),
    )
  ) {
    throw Error("Invalid task catalog");
  }
}
for (const [key, spec] of Object.entries(catalog)) {
  if (!/^[a-z]{1,30}$/.test(key)) throw Error("Invalid example key");
  validate(spec);
}
export function create(key, fault = false) {
  if (
    typeof key !== "string" ||
    !Object.hasOwn(catalog, key) ||
    typeof fault !== "boolean"
  )
    throw Error("Invalid scenario");
  return {
    id: randomUUID(),
    key,
    fault,
    model,
    state: "running",
    started: Date.now(),
    events: [],
    tokens: 0,
  };
}
function verify(workerData) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./verify.js", import.meta.url), {
      workerData,
      resourceLimits: { maxOldGenerationSizeMb: 48 },
    });
    const timer = setTimeout(() => {
      w.terminate();
      reject(Error("Verifier timeout"));
    }, 5000);
    w.once("message", resolve);
    w.once("error", reject);
    w.once("exit", () => {
      clearTimeout(timer);
      reject(Error("Verifier exited"));
    });
  });
}
export async function execute(run, save, lessons = [], ask = infer) {
  const spec = catalog[run.key],
    keys = Object.keys(spec.steps).sort();
  const signal = AbortSignal.timeout(180000);
  function emit(stage, message) {
    run.events.push({ stage, message, ms: Date.now() - run.started });
    save(run);
  }
  async function call(stage, role, prompt, choices) {
    const start = Date.now();
    const { answer, tokens } = await ask(role, prompt, choices, signal);
    run.tokens += tokens;
    emit(stage, role + " · " + answer + " (" + (Date.now() - start) + " ms)");
    return answer;
  }
  try {
    emit(1, spec.brief);
    const context = lessons.slice(-2).join(" ");
    if (context) emit(1, "Memory · " + context);
    const first = await call(
      1,
      "Planner",
      context +
        " " +
        spec.brief +
        " Which function comes FIRST? " +
        keys.map((k) => k + " = " + spec.steps[k][0]).join(", "),
      keys,
    );
    const order = [first, keys.find((k) => k !== first)];
    run.order = order;
    emit(2, "Parallel jobs started · " + order.join(" + "));
    const jobs = await Promise.allSettled(
      order.map(async (k) => {
        const task = spec.steps[k][0];
        const raw = await call(
          2,
          k,
          task +
            '. Write just the JavaScript arithmetic expression using variable x. Example for adding 4: {"answer":"x + 4"}',
        );
        try {
          return canonical(raw);
        } catch {
          return canonical(
            await call(
              2,
              k + " retry",
              task + ". Choose the expression.",
              spec.steps[k].slice(1).sort(),
            ),
          );
        }
      }),
    );
    for (const job of jobs) if (job.status === "rejected") throw job.reason;
    const expressions = Object.fromEntries(
      order.map((k, i) => [k, jobs[i].value]),
    );
    if (run.fault) {
      expressions[order[0]] = "x + 999";
      emit(2, "Fault injection · first expression replaced with x + 999");
    }
    emit(3, "Executing the compiled module in a fresh worker");
    let { source, rows } = await verify({
      order,
      expressions,
      tests: spec.tests,
    });
    if (rows.some((r) => !r.pass) && !run.fault) {
      const reversed = [...order].reverse();
      const candidate = await verify({
        order: reversed,
        expressions,
        tests: spec.tests,
      });
      if (candidate.rows.every((r) => r.pass)) {
        run.repair =
          "Initial order " +
          order.join(" → ") +
          " failed. Reversed composition passed all checks.";
        emit(3, run.repair);
        run.order = reversed;
        ({ source, rows } = candidate);
      }
    }
    run.rows = rows;
    const passed = rows.filter((r) => r.pass).length;
    const evidence =
      passed + " of " + rows.length + " end-to-end tests passed.";
    emit(3, evidence);
    const audit = await call(
      3,
      "Verifier",
      spec.brief +
        "\n" +
        source +
        "\n" +
        evidence +
        " Is the implementation correct?",
      ["correct", "incorrect"],
    );
    const judge = await call(
      4,
      "Judge",
      spec.brief +
        "\n" +
        source +
        "\n" +
        evidence +
        " Verifier says " +
        audit +
        ". Accept only if all tests passed and code is correct.",
      ["accept", "reject"],
    );
    run.score =
      Math.round((80 * passed) / rows.length) +
      (audit === "correct" ? 10 : 0) +
      (judge === "accept" ? 10 : 0);
    emit(4, "Score " + run.score + "/100 · 100 required");
    if (run.score === 100 && passed === rows.length) {
      run.source = source;
      run.digest = createHash("sha256").update(source).digest("hex");
      run.state = "review";
      emit(5, "Verified module ready for inspection");
    } else {
      emit(5, "Review skipped · gate closed");
      await remember(run, "blocked", emit, call);
    }
  } catch (e) {
    run.state = "error";
    emit(
      run.events.at(-1)?.stage || 1,
      "Stopped · " +
        (/^(Model HTTP \d+|Verifier timeout|Invalid model decision)$/.test(
          e.message,
        )
          ? e.message
          : "Check model connectivity, schema and timeout"),
    );
  }
  return run;
}
const tips = [
  "Check the operation order against the brief before composing functions.",
  "Test zero and boundary inputs before requesting approval.",
  "Recheck constants and operators against the task after a mismatch.",
];
async function remember(run, outcome, emit, call) {
  const fallback = outcome === "approved" ? tips[1] : tips[2];
  try {
    run.lesson = await call(
      6,
      "Memory",
      "Select one lesson for a " +
        outcome +
        " run. " +
        JSON.stringify(run.rows.slice(0, 2)),
      tips,
    );
  } catch {
    run.lesson = fallback;
    emit(6, "Model unavailable · using a fixed lesson");
  }
  run.state = outcome;
  emit(6, "Recorded in CLAUDE.md · " + outcome);
}
export async function decide(run, digest, decision, save, ask = infer) {
  if (
    run.state !== "review" ||
    digest !== run.digest ||
    !["approved", "rejected"].includes(decision)
  )
    throw Error("Review conflict");
  const emit = (stage, message) => {
    run.events.push({ stage, message, ms: Date.now() - run.started });
    save(run);
  };
  run.state = "recording";
  run.decision = decision;
  emit(5, "Human decision · " + decision);
  await remember(run, decision, emit, async (stage, role, prompt, choices) => {
    const result = await ask(role, prompt, choices, AbortSignal.timeout(45000));
    run.tokens += result.tokens;
    emit(stage, role + " · " + result.answer);
    return result.answer;
  });
}
