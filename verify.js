import { parentPort, workerData } from "node:worker_threads";
// Only canonical arithmetic expressions enter generated source.
export function canonical(value) {
  const match = /^x\s*([+*/-])\s*(0|[1-9]\d{0,5})(\.\d{1,5})?$/.exec(
    value.trim(),
  );
  if (!match) throw Error("Invalid expression");
  return "x " + match[1] + " " + match[2] + (match[3] || "");
}
export function compile(order, expressions) {
  if (
    order.length !== 2 ||
    new Set(order).size !== 2 ||
    order.some((k) => !/^step[a-z]+$/.test("step" + k))
  )
    throw Error("Invalid plan");
  const functions = order.map(
    (k) => "const step" + k + " = x => " + canonical(expressions[k]) + ";",
  );
  return [
    ...functions,
    "",
    "export function calculate(x) {",
    '  if (!Number.isFinite(x)) throw new TypeError("Expected a finite number");',
    "  return step" + order[1] + "(step" + order[0] + "(x));",
    "}",
    "",
  ].join("\n");
}
if (parentPort) {
  const { order, expressions, tests } = workerData;
  const source = compile(order, expressions);
  const { calculate } = await import(
    "data:text/javascript;base64," + Buffer.from(source).toString("base64")
  );
  const rows = tests.map(([input, expected]) => {
    const actual = calculate(input);
    return {
      input,
      expected,
      actual,
      pass: Number.isFinite(actual) && Math.abs(expected - actual) < 1e-8,
    };
  });
  parentPort.postMessage({ source, rows });
}
