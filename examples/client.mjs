// Usage: node examples/client.mjs run latency [--fault]
//        node examples/client.mjs review ID DIGEST approved|rejected
import { setTimeout as delay } from "node:timers/promises";
const origin = "http://127.0.0.1:" + (process.env.PORT || "3030");
async function request(path, body, token) {
  const options = { signal: AbortSignal.timeout(10000), redirect: "error" };
  if (body) {
    options.method = "POST";
    options.headers = {
      Origin: origin,
      "X-Relay": token,
      "Content-Type": "application/json",
    };
    options.body = JSON.stringify(body);
  }
  const response = await fetch(origin + path, options);
  const data = await response.json();
  if (!response.ok) throw Error(response.status + " " + data);
  return data;
}

async function main() {
  const [command, key, arg, decision, ...extra] = process.argv.slice(2);
  const session = await request("/api");
  let receipt;
  if (command === "run" && Object.hasOwn(session.catalog, key) &&
      (!arg || arg === "--fault") && !decision && !extra.length) {
    receipt = await request("/run", { key, fault: Boolean(arg) }, session.token);
  } else if (command === "review" && key && arg &&
             ["approved", "rejected"].includes(decision) && !extra.length) {
    receipt = await request("/review", { id: key, digest: arg, decision }, session.token);
  } else {
    throw Error("Expected run KEY [--fault] or review ID DIGEST approved|rejected");
  }
  console.error("Admitted", receipt.id);
  const deadline = Date.now() + 250000;
  while (Date.now() < deadline) {
    const snapshot = await request("/api");
    const run = snapshot.runs.find((item) => item.id === receipt.id);
    if (run && !["running", "recording"].includes(run.state)) {
      console.log(JSON.stringify(run, null, 2));
      if (run.state === "error") process.exitCode = 1;
      return;
    }
    await delay(500);
  }
  throw Error("Polling timed out. Inspect history before submitting again.");
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
